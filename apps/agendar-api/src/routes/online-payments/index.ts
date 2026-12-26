import { and, count, desc, eq, inArray, type SQL, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import {
  authorizationUrl,
  exchangeCode,
  MercadoPagoError,
  mercadoPagoConfigured,
} from "@/clients/mercado-pago"
import { db } from "@/db"
import {
  clubMemberships,
  customers,
  establishments,
  onlinePayments,
  onlineSubscriptions,
  paymentAccounts,
} from "@/db/schema"
import { env } from "@/env"
import { auth } from "@/middlewares/auth"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import {
  activeAutoRenewals,
  refundByOwner,
  settleCancellation,
  settleRefund,
} from "@/utils/online-payments"
import { savePaymentAccount } from "@/utils/payment-account"
import { reaisToCents } from "@/utils/price"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"
import { isSignedValue, signValue } from "@/utils/secret-box"

const STATE_PURPOSE = "mercado-pago-state"
const STATE_TTL_MS = 30 * 60 * 1000
const day = z.string().date("Formato deve ser YYYY-MM-DD")

const onlinePaymentSchema = z.object({
  id: z.string().uuid(),
  customerName: z.string(),
  kind: z.enum(["package", "club"]),
  description: z.string(),
  automatic: z.boolean(),
  paidAt: z.string(),
  paymentType: z.enum(["pix", "credit_card", "debit_card", "other"]).nullable(),
  // Centavos.
  amount: z.string(),
  netAmount: z.string().nullable(),
  refundedAmount: z.string(),
  refund: z
    .object({
      status: z.enum(["pending", "failed", "done"]),
      amount: z.string(),
      error: z.string().nullable(),
    })
    .nullable(),
})

/** Página do painel para onde o Mercado Pago devolve o dono. */
const redirectUri = () => `${env.FRONTEND_URL}/app/mercado-pago`

function createState(establishmentId: string) {
  const value = `${establishmentId}.${Date.now() + STATE_TTL_MS}`
  return `${value}.${signValue(STATE_PURPOSE, value)}`
}

/** Loja do estado que voltou, se foi o Agendar que o criou há pouco. */
function readState(state: string) {
  const [establishmentId, expires, signature] = state.split(".")
  if (!establishmentId || !expires || !signature) return null
  const valid = isSignedValue(
    STATE_PURPOSE,
    `${establishmentId}.${expires}`,
    signature
  )
  return valid && Number(expires) > Date.now() ? establishmentId : null
}

/**
 * Pagamento online da loja: configuração em Minha loja e recebimentos nos
 * relatórios. Só o dono: as
 * rotas não estão em nenhuma área liberada ao profissional.
 */
export async function onlinePaymentsRoutes(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)

    typedApp.get(
      "/online-payments",
      {
        schema: {
          tags: ["Online payments"],
          summary: "Formas de pagamento da loja e conta do Mercado Pago",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          response: {
            200: z.object({
              // O Agendar já tem as chaves do Mercado Pago.
              available: z.boolean(),
              online: z.boolean(),
              store: z.boolean(),
              autoRenewals: z.number().int(),
              account: z
                .object({
                  label: z.string().nullable(),
                  testMode: z.boolean(),
                  needsReconnect: z.boolean(),
                })
                .nullable(),
            }),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const [establishment, account, renewals] = await Promise.all([
          db.query.establishments.findFirst({
            where: eq(establishments.id, establishmentId),
            columns: { onlinePaymentEnabled: true, storePaymentEnabled: true },
          }),
          db.query.paymentAccounts.findFirst({
            where: eq(paymentAccounts.establishmentId, establishmentId),
          }),
          activeAutoRenewals([establishmentId]),
        ])
        return reply.send({
          available: mercadoPagoConfigured(),
          online: !!account && !!establishment?.onlinePaymentEnabled,
          store: establishment?.storePaymentEnabled ?? true,
          autoRenewals: renewals.length,
          account: account
            ? {
                label: account.label,
                testMode: !account.liveMode,
                needsReconnect: account.needsReconnect,
              }
            : null,
        })
      }
    )

    typedApp.patch(
      "/online-payments/settings",
      {
        schema: {
          tags: ["Online payments"],
          summary: "Escolher pagamento online, na loja ou os dois",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          body: z.object({ online: z.boolean(), store: z.boolean() }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { online, store } = request.body
        if (!online && !store) {
          throw new BadRequestError("Deixe pelo menos uma forma ligada")
        }
        if (online) {
          const account = await db.query.paymentAccounts.findFirst({
            where: eq(paymentAccounts.establishmentId, establishmentId),
            columns: { establishmentId: true },
          })
          if (!account) {
            throw new BadRequestError(
              "Conecte o Mercado Pago antes de ligar o pagamento online"
            )
          }
        }
        await db
          .update(establishments)
          .set({ onlinePaymentEnabled: online, storePaymentEnabled: store })
          .where(eq(establishments.id, establishmentId))
        return reply.status(204).send(null)
      }
    )

    typedApp.post(
      "/online-payments/connect",
      {
        schema: {
          tags: ["Online payments"],
          summary: "Endereço para o dono autorizar a conta do Mercado Pago",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          response: { 200: z.object({ url: z.string() }) },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        if (!mercadoPagoConfigured()) {
          throw new BadRequestError("O pagamento online ainda não está pronto")
        }
        return reply.send({
          url: authorizationUrl(createState(establishmentId), redirectUri()),
        })
      }
    )

    typedApp.post(
      "/online-payments/connect/finish",
      {
        schema: {
          tags: ["Online payments"],
          summary: "Concluir a conexão com o código do Mercado Pago",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          body: z.object({ code: z.string().min(1), state: z.string().min(1) }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const partnerId = await request.getCurrentPartnerId()
        const establishmentId = readState(request.body.state)
        // O estado diz a loja; ela precisa ser de quem está logado.
        const establishment = establishmentId
          ? await db.query.establishments.findFirst({
              where: and(
                eq(establishments.id, establishmentId),
                eq(establishments.ownerId, partnerId)
              ),
              columns: { id: true },
            })
          : undefined
        if (!establishment) {
          throw new BadRequestError(
            "A conexão expirou. Tente conectar de novo."
          )
        }
        try {
          const tokens = await exchangeCode(request.body.code, redirectUri())
          await savePaymentAccount(establishment.id, tokens)
        } catch (err) {
          if (!(err instanceof MercadoPagoError)) throw err
          request.log.error(
            { status: err.status, body: err.body },
            "Mercado Pago recusou a conexão"
          )
          throw new BadRequestError(
            "O Mercado Pago não confirmou a conexão. Tente conectar de novo."
          )
        }
        return reply.status(204).send(null)
      }
    )

    // Sem a conta não dá mais para acompanhar as cobranças: as mensalidades
    // automáticas param antes (valem até o fim do mês pago).
    typedApp.delete(
      "/online-payments/connect",
      {
        schema: {
          tags: ["Online payments"],
          summary: "Desconectar o Mercado Pago",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const [{ refunds }] = await db
          .select({ refunds: count() })
          .from(onlinePayments)
          .where(
            and(
              eq(onlinePayments.establishmentId, establishmentId),
              inArray(onlinePayments.refundStatus, ["pending", "failed"])
            )
          )
        if (refunds > 0) {
          throw new BadRequestError(
            "Há devolução a clientes ainda não concluída. Resolva antes de desconectar."
          )
        }
        await db
          .update(establishments)
          .set({ onlinePaymentEnabled: false, storePaymentEnabled: true })
          .where(eq(establishments.id, establishmentId))
        const renewals = await activeAutoRenewals([establishmentId])
        for (const subscription of renewals) {
          const [canceling] = await db
            .update(onlineSubscriptions)
            .set({ status: "canceling" })
            .where(eq(onlineSubscriptions.id, subscription.id))
            .returning()
          if (canceling.membershipId) {
            await db
              .update(clubMemberships)
              .set({ autoRenew: false })
              .where(eq(clubMemberships.id, canceling.membershipId))
          }
          if (!(await settleCancellation(canceling, request.log))) {
            throw new BadRequestError(
              "O Mercado Pago não confirmou o fim das cobranças no cartão. Reconecte a conta ou tente de novo em alguns minutos."
            )
          }
        }
        await db
          .delete(paymentAccounts)
          .where(eq(paymentAccounts.establishmentId, establishmentId))
        return reply.status(204).send(null)
      }
    )

    typedApp.get(
      "/online-payments/history",
      {
        schema: {
          tags: ["Online payments"],
          summary: "Pagamentos online do período e devoluções pendentes",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          querystring: z.object({ startDate: day, endDate: day }),
          response: {
            200: z.object({
              payments: z.array(onlinePaymentSchema),
              // Devoluções por concluir, de qualquer período.
              openRefunds: z.array(onlinePaymentSchema),
            }),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { startDate, endDate } = request.query
        const paidOn = sql`(${onlinePayments.paidAt} at time zone 'America/Sao_Paulo')::date`
        const list = async (filter: SQL | undefined) => {
          const rows = await db
            .select({ payment: onlinePayments, customerName: customers.name })
            .from(onlinePayments)
            .innerJoin(customers, eq(onlinePayments.customerId, customers.id))
            .where(
              and(
                eq(onlinePayments.establishmentId, establishmentId),
                eq(onlinePayments.status, "approved"),
                filter
              )
            )
            .orderBy(desc(onlinePayments.paidAt))
          return rows.map(({ payment, customerName }) => ({
            id: payment.id,
            customerName,
            kind: payment.kind,
            description: payment.description,
            automatic: payment.subscriptionId !== null,
            paidAt: (payment.paidAt ?? payment.createdAt).toISOString(),
            paymentType: payment.paymentType,
            amount: reaisToCents(payment.amount),
            netAmount: payment.netAmount && reaisToCents(payment.netAmount),
            refundedAmount: reaisToCents(payment.refundedAmount),
            refund: payment.refundStatus && {
              status: payment.refundStatus,
              amount: reaisToCents(
                payment.refundAmount ?? payment.refundedAmount
              ),
              error: payment.refundError,
            },
          }))
        }
        const [payments, openRefunds] = await Promise.all([
          list(sql`${paidOn} between ${startDate} and ${endDate}`),
          list(inArray(onlinePayments.refundStatus, ["pending", "failed"])),
        ])
        return reply.send({ payments, openRefunds })
      }
    )

    typedApp.post(
      "/online-payments/:id/refund",
      {
        schema: {
          tags: ["Online payments"],
          summary: "Devolver um pagamento (valor decidido pelo dono)",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            amountCents: z.number().int().min(1),
            // Também encerra o pacote ou a assinatura.
            cancel: z.boolean(),
          }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        await refundByOwner(
          { establishmentId, orderId: request.params.id, ...request.body },
          request.log
        )
        return reply.status(204).send(null)
      }
    )

    typedApp.post(
      "/online-payments/:id/refund/retry",
      {
        schema: {
          tags: ["Online payments"],
          summary: "Tentar de novo uma devolução que falhou",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({ id: z.string().uuid() }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const find = () =>
          db.query.onlinePayments.findFirst({
            where: and(
              eq(onlinePayments.id, request.params.id),
              eq(onlinePayments.establishmentId, establishmentId)
            ),
          })
        if (!(await find()))
          throw new BadRequestError("Pagamento não encontrado")
        await settleRefund(request.params.id, request.log)
        const after = await find()
        if (after?.refundStatus === "failed") {
          throw new BadRequestError(
            after.refundError ?? "A devolução não foi concluída"
          )
        }
        return reply.status(204).send(null)
      }
    )
  })
}
