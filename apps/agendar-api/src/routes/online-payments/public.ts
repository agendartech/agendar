import { and, eq, isNotNull } from "drizzle-orm"
import type { FastifyBaseLogger, FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  clubMemberships,
  clubPlans,
  customerServicePackages,
  customers,
  establishments,
  type OnlinePayment,
  type OnlineSubscription,
  onlinePayments,
  onlineSubscriptions,
} from "@/db/schema"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import {
  cancelMembership,
  cancelOnlinePackage,
  cancelUnpaidSubscription,
  PAYMENT_KEY_PURPOSE,
  quoteRefund,
  saoPauloDay,
  startAutoRenewal,
  startCheckout,
  stopAutoRenewal,
  syncOrder,
  syncSubscription,
} from "@/utils/online-payments"
import { reaisToCents } from "@/utils/price"
import { isSignedValue, signValue } from "@/utils/secret-box"

const phone = z
  .string()
  .transform(value => value.replace(/\D/g, ""))
  .refine(value => value.length >= 10, "Celular inválido")

const buyer = { name: z.string().trim().min(2), phone }

/** Não consulta o Mercado Pago a cada atualização da tela do cliente. */
const SYNC_EVERY_MS = 4000

const purchaseSchema = z.object({
  id: z.string().uuid(),
  // O mesmo pacote ou assinatura pode ter vários pagamentos.
  targetId: z.string().uuid(),
  kind: z.enum(["package", "club"]),
  name: z.string(),
  // Centavos.
  amount: z.string(),
  status: z.enum([
    // Falta o cliente pagar (ou o Mercado Pago confirmar).
    "pending",
    // Cartão autorizado, primeira cobrança a caminho.
    "processing",
    "active",
    // Usado até o fim ou mensalidade vencida.
    "finished",
    "canceled",
    "expired",
    // Pago sem poder ativar: o dinheiro volta inteiro.
    "returned",
  ]),
  // Com status "pending": Pix gerado, cartão em análise ou recusado. Null:
  // o cliente voltou sem tentar pagar.
  attempt: z.enum(["waiting", "review", "refused"]).nullable(),
  checkoutUrl: z.string().nullable(),
  sessions: z.object({ remaining: z.number(), total: z.number() }).nullable(),
  paidUntil: z.string().nullable(),
  autoRenew: z.boolean(),
  // Quanto volta se cancelar agora (centavos).
  cancelRefund: z.string(),
  refund: z
    .object({ status: z.enum(["pending", "done"]), amount: z.string() })
    .nullable(),
})
type Purchase = z.infer<typeof purchaseSchema>

async function findShop(slug: string) {
  const shop = await db.query.establishments.findFirst({
    where: eq(establishments.slug, slug),
    columns: { id: true, name: true, slug: true },
  })
  if (!shop) throw new BadRequestError("Loja não encontrada")
  return shop
}

type Found =
  | { type: "order"; row: OnlinePayment }
  | { type: "subscription"; row: OnlineSubscription }

/** Compra do link do cliente; a chave prova que foi ele quem comprou. */
async function findPurchase(slug: string, id: string, key: string) {
  const shop = await findShop(slug)
  if (isSignedValue(PAYMENT_KEY_PURPOSE, id, key)) {
    const order = await db.query.onlinePayments.findFirst({
      where: and(
        eq(onlinePayments.id, id),
        eq(onlinePayments.establishmentId, shop.id)
      ),
    })
    if (order) return { type: "order", row: order } as Found
    const subscription = await db.query.onlineSubscriptions.findFirst({
      where: and(
        eq(onlineSubscriptions.id, id),
        eq(onlineSubscriptions.establishmentId, shop.id)
      ),
    })
    if (subscription) {
      return { type: "subscription", row: subscription } as Found
    }
  }
  throw new BadRequestError("Compra não encontrada")
}

/** Traz a situação do Mercado Pago se a compra ainda espera algo dele. */
async function refresh(found: Found, log: FastifyBaseLogger): Promise<Found> {
  const { row } = found
  const waiting =
    found.type === "order"
      ? found.row.status !== "approved"
      : !found.row.membershipId &&
        ["pending", "authorized"].includes(found.row.status)
  const recent =
    row.lastCheckedAt &&
    Date.now() - row.lastCheckedAt.getTime() < SYNC_EVERY_MS
  if (!waiting || recent) return found
  try {
    if (found.type === "order") {
      await syncOrder(found.row, log)
      const order = await db.query.onlinePayments.findFirst({
        where: eq(onlinePayments.id, row.id),
      })
      return order ? { type: "order", row: order } : found
    }
    await syncSubscription(row.id, log)
    const subscription = await db.query.onlineSubscriptions.findFirst({
      where: eq(onlineSubscriptions.id, row.id),
    })
    return subscription ? { type: "subscription", row: subscription } : found
  } catch (err) {
    log.error(err, "Erro ao consultar pagamento no Mercado Pago")
    return found
  }
}

function refundOf(orders: OnlinePayment[]): Purchase["refund"] {
  const refunds = orders.filter(order => order.refundStatus)
  if (refunds.length === 0) return null
  const waiting = refunds.filter(order => order.refundStatus !== "done")
  // Enquanto falta algo, mostra o que ainda vai voltar.
  const cents = (waiting.length > 0 ? waiting : refunds).reduce(
    (sum, order) =>
      sum +
      Math.round(
        Number(waiting.length > 0 ? order.refundAmount : order.refundedAmount) *
          100
      ),
    0
  )
  return {
    status: waiting.length > 0 ? "pending" : "done",
    amount: String(cents),
  }
}

async function present(found: Found): Promise<Purchase> {
  const { row } = found
  const kind = found.type === "order" ? found.row.kind : "club"
  const base = {
    id: row.id,
    targetId: row.id,
    kind,
    name: "",
    amount: reaisToCents(row.amount),
    attempt: null,
    checkoutUrl: null,
    sessions: null,
    paidUntil: null,
    autoRenew: false,
    cancelRefund: "0",
    refund: null,
  } satisfies Partial<Purchase>

  if (found.type === "order") base.name = found.row.description
  else {
    const plan = await db.query.clubPlans.findFirst({
      where: eq(clubPlans.id, found.row.planId),
      columns: { name: true },
    })
    base.name = plan?.name ?? "Assinatura"
  }

  if (found.type === "order") {
    if (found.row.status !== "approved") {
      return {
        ...base,
        status: found.row.status,
        attempt: found.row.status === "pending" ? found.row.attempt : null,
        checkoutUrl:
          found.row.status === "pending" ? found.row.checkoutUrl : null,
      }
    }
    if (!found.row.activated) {
      return { ...base, status: "returned", refund: refundOf([found.row]) }
    }
    if (kind === "package") {
      const purchase = found.row.purchaseId
        ? await db.query.customerServicePackages.findFirst({
            where: eq(customerServicePackages.id, found.row.purchaseId),
          })
        : undefined
      const refund = refundOf([found.row])
      if (!purchase || purchase.canceledAt) {
        return { ...base, status: "canceled", refund }
      }
      const over =
        purchase.remainingSessions === 0 ||
        (purchase.expiresAt !== null && purchase.expiresAt < new Date())
      return {
        ...base,
        targetId: purchase.id,
        status: over ? "finished" : "active",
        sessions: {
          remaining: purchase.remainingSessions,
          total: purchase.totalSessions,
        },
        cancelRefund: String(await quoteRefund(found.row)),
        refund,
      }
    }
  }

  const membership = row.membershipId
    ? await db.query.clubMemberships.findFirst({
        where: eq(clubMemberships.id, row.membershipId),
      })
    : undefined
  if (!membership) {
    // Só mensalidade automática chega aqui sem assinatura criada.
    const status =
      found.type === "order"
        ? "canceled"
        : found.row.status === "pending"
          ? "pending"
          : found.row.status === "authorized"
            ? "processing"
            : "canceled"
    return {
      ...base,
      status,
      checkoutUrl:
        found.type === "subscription" && status === "pending"
          ? found.row.checkoutUrl
          : null,
    }
  }
  const orders = await db.query.onlinePayments.findMany({
    where: and(
      eq(onlinePayments.membershipId, membership.id),
      isNotNull(onlinePayments.refundStatus)
    ),
  })
  const shared = {
    ...base,
    targetId: membership.id,
    paidUntil: membership.paidUntil,
    refund: refundOf(orders),
  }
  if (membership.status === "canceled") return { ...shared, status: "canceled" }
  const current =
    membership.autoRenew ||
    (membership.paidUntil !== null && membership.paidUntil >= saoPauloDay())
  return {
    ...shared,
    status: current ? "active" : "finished",
    autoRenew: membership.autoRenew,
    cancelRefund: String(
      await quoteRefund({ purchaseId: null, membershipId: membership.id })
    ),
  }
}

/** Pagamento online no link do cliente (prefixo /public). */
export async function publicOnlinePaymentsRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>()

  typedApp.post(
    "/:slug/online-payments",
    {
      schema: {
        tags: ["Public"],
        summary: "Pagar online um pacote ou assinatura",
        params: z.object({ slug: z.string() }),
        body: z.discriminatedUnion("type", [
          z.object({
            type: z.literal("package"),
            packageId: z.string().uuid(),
            ...buyer,
          }),
          // Um mês, no Pix ou no cartão.
          z.object({
            type: z.literal("club"),
            planId: z.string().uuid(),
            ...buyer,
          }),
          // Cobrada no cartão todo mês. O Mercado Pago exige o e-mail.
          z.object({
            type: z.literal("club-auto"),
            planId: z.string().uuid(),
            email: z.string().trim().email("E-mail inválido"),
            ...buyer,
          }),
        ]),
        response: {
          201: z.object({
            id: z.string().uuid(),
            key: z.string(),
            url: z.string(),
          }),
        },
      },
    },
    async (request, reply) => {
      const shop = await findShop(request.params.slug)
      const { body } = request
      let customer = await db.query.customers.findFirst({
        where: and(
          eq(customers.establishmentId, shop.id),
          eq(customers.phoneNumber, body.phone)
        ),
        columns: { id: true, name: true },
      })
      if (!customer) {
        ;[customer] = await db
          .insert(customers)
          .values({
            establishmentId: shop.id,
            name: body.name,
            phoneNumber: body.phone,
          })
          .returning({ id: customers.id, name: customers.name })
      }
      const started =
        body.type === "club-auto"
          ? await startAutoRenewal(
              { shop, customer, planId: body.planId, email: body.email },
              request.log
            )
          : await startCheckout(
              {
                shop,
                customer,
                item:
                  body.type === "package"
                    ? { kind: "package", packageId: body.packageId }
                    : { kind: "club", planId: body.planId },
              },
              request.log
            )
      return reply
        .status(201)
        .send({ ...started, key: signValue(PAYMENT_KEY_PURPOSE, started.id) })
    }
  )

  const purchaseParams = z.object({
    slug: z.string(),
    id: z.string().uuid(),
  })

  typedApp.get(
    "/:slug/online-payments/:id",
    {
      schema: {
        tags: ["Public"],
        summary: "Situação de uma compra online do cliente",
        params: purchaseParams,
        querystring: z.object({ key: z.string() }),
        response: { 200: purchaseSchema },
      },
    },
    async (request, reply) => {
      const { slug, id } = request.params
      const found = await findPurchase(slug, id, request.query.key)
      return reply.send(await present(await refresh(found, request.log)))
    }
  )

  typedApp.post(
    "/:slug/online-payments/:id/cancel",
    {
      schema: {
        tags: ["Public"],
        summary: "Cancelar uma compra online, com a devolução pela regra",
        params: purchaseParams,
        body: z.object({
          key: z.string(),
          // "renewal": só para a cobrança; vale até o fim do mês pago.
          mode: z.enum(["all", "renewal"]).default("all"),
        }),
        response: { 200: purchaseSchema },
      },
    },
    async (request, reply) => {
      const { slug, id } = request.params
      const { key, mode } = request.body
      const found = await findPurchase(slug, id, key)
      const { row } = found
      if (row.membershipId) {
        if (mode === "renewal") {
          await stopAutoRenewal(row.membershipId, request.log)
        } else {
          await cancelMembership(
            {
              establishmentId: row.establishmentId,
              membershipId: row.membershipId,
            },
            request.log
          )
        }
      } else if (found.type === "subscription") {
        await cancelUnpaidSubscription(row.id, request.log)
      } else if (found.row.purchaseId && found.row.activated) {
        await cancelOnlinePackage(found.row.purchaseId, request.log)
      } else {
        throw new BadRequestError("Esta compra não pode ser cancelada")
      }
      return reply.send(await present(await findPurchase(slug, id, key)))
    }
  )
}
