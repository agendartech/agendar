import { eq } from "drizzle-orm"
import type { FastifyBaseLogger, FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import {
  getAuthorizedPayment,
  getPayment,
  MercadoPagoError,
} from "@/clients/mercado-pago"
import { db } from "@/db"
import {
  onlinePayments,
  onlineSubscriptions,
  paymentAccounts,
} from "@/db/schema"
import { applyPayment, syncSubscription } from "@/utils/online-payments"
import { withAccount } from "@/utils/payment-account"

const isUuid = (value: string | null): value is string =>
  z.string().uuid().safeParse(value).success

/**
 * Avisos do Mercado Pago. O aviso só diz o que mudou: a situação é sempre
 * lida da API deles com o token da loja, então um aviso falso não muda nada.
 */
export async function mercadoPagoWebhook(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    "/webhook/mercado-pago",
    {
      schema: {
        tags: ["Online payments"],
        summary: "Avisos de pagamento do Mercado Pago",
        body: z
          .object({
            type: z.string().optional(),
            user_id: z.coerce.string().optional(),
            data: z.object({ id: z.coerce.string() }).partial().optional(),
          })
          .passthrough(),
        response: { 200: z.object({ received: z.boolean() }) },
      },
    },
    async (request, reply) => {
      const { type, user_id: mpUserId, data } = request.body
      if (type && mpUserId && data?.id) {
        await handle(type, mpUserId, data.id, request.log)
      }
      return reply.send({ received: true })
    }
  )
}

async function handle(
  type: string,
  mpUserId: string,
  id: string,
  log: FastifyBaseLogger
) {
  if (type === "subscription_preapproval") {
    const subscription = await db.query.onlineSubscriptions.findFirst({
      where: eq(onlineSubscriptions.mpPreapprovalId, id),
      columns: { id: true },
    })
    if (subscription) await syncSubscription(subscription.id, log)
    return
  }
  if (type !== "payment" && type !== "subscription_authorized_payment") return

  const account = await db.query.paymentAccounts.findFirst({
    where: eq(paymentAccounts.mpUserId, mpUserId),
    columns: { establishmentId: true },
  })
  if (!account) return
  try {
    if (type === "subscription_authorized_payment") {
      const charge = await withAccount(account.establishmentId, log, token =>
        getAuthorizedPayment(token, id)
      )
      await handle(
        "subscription_preapproval",
        mpUserId,
        charge.preapproval_id,
        log
      )
      return
    }
    const payment = await withAccount(account.establishmentId, log, token =>
      getPayment(token, id)
    )
    const reference = payment.external_reference
    const order =
      (await db.query.onlinePayments.findFirst({
        where: eq(onlinePayments.mpPaymentId, id),
      })) ??
      (isUuid(reference)
        ? await db.query.onlinePayments.findFirst({
            where: eq(onlinePayments.id, reference),
          })
        : undefined)
    if (order) {
      await applyPayment(order.id, payment, mpUserId, log)
      return
    }
    // Cobrança da mensalidade automática.
    if (isUuid(reference)) {
      const subscription = await db.query.onlineSubscriptions.findFirst({
        where: eq(onlineSubscriptions.id, reference),
        columns: { id: true },
      })
      if (subscription) await syncSubscription(subscription.id, log)
    }
  } catch (err) {
    // Pagamento que não existe ou não é desta loja: repetir não adianta.
    if (err instanceof MercadoPagoError && err.status === 404) return
    throw err
  }
}
