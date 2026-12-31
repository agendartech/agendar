import {
  and,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  type SQL,
} from "drizzle-orm"
import type { PgColumn } from "drizzle-orm/pg-core"
import type { FastifyBaseLogger } from "fastify"
import { mercadoPagoConfigured } from "@/clients/mercado-pago"
import { sendWhatsAppMessage } from "@/clients/zapi"
import { db } from "@/db"
import {
  clubMemberships,
  clubPlans,
  customers,
  establishments,
  onlinePayments,
  onlineSubscriptions,
  paymentAccounts,
} from "@/db/schema"
import { env } from "@/env"
import { addDays } from "@/routes/club"
import {
  cancelUnpaidSubscription,
  saoPauloDay,
  settleCancellation,
  settleRefund,
  syncOrder,
  syncSubscription,
} from "@/utils/online-payments"
import { sendWebPush } from "@/utils/web-push"

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** Depois disto a página de pagamento já venceu e nada mais chega. */
const ORDER_EXPIRES_MS = 3 * DAY
/** Devolução recusada (ex.: sem saldo) é tentada de novo a cada 6 horas. */
const REFUND_RETRY_MS = 6 * HOUR
const REFUND_MAX_AGE_MS = 180 * DAY

const ago = (ms: number) => new Date(Date.now() - ms)
const olderThan = (column: PgColumn, ms: number) =>
  or(isNull(column), lt(column, ago(ms))) as SQL

/** Lojas com conta em ordem: sem ela, tentar de novo só repete o erro. */
const connected = (column: PgColumn) =>
  inArray(
    column,
    db
      .select({ id: paymentAccounts.establishmentId })
      .from(paymentAccounts)
      .where(eq(paymentAccounts.needsReconnect, false))
  )

async function each<T>(
  items: T[],
  run: (item: T) => Promise<unknown>,
  log: FastifyBaseLogger
) {
  for (const item of items) {
    try {
      await run(item)
    } catch (err) {
      log.error(err, "Erro ao conferir pagamento online")
    }
  }
}

/** Rede de segurança para aviso do Mercado Pago que não chegou. */
export async function reconcileOnlinePayments(log: FastifyBaseLogger) {
  const orders = await db.query.onlinePayments.findMany({
    where: and(
      eq(onlinePayments.status, "pending"),
      connected(onlinePayments.establishmentId),
      gt(onlinePayments.createdAt, ago(ORDER_EXPIRES_MS)),
      or(
        and(
          gt(onlinePayments.createdAt, ago(HOUR)),
          olderThan(onlinePayments.lastCheckedAt, 2 * MINUTE)
        ),
        olderThan(onlinePayments.lastCheckedAt, 30 * MINUTE)
      )
    ),
    limit: 50,
  })
  await each(orders, order => syncOrder(order, log), log)
  await db
    .update(onlinePayments)
    .set({ status: "expired" })
    .where(
      and(
        eq(onlinePayments.status, "pending"),
        lt(onlinePayments.createdAt, ago(ORDER_EXPIRES_MS))
      )
    )

  const refunds = await db.query.onlinePayments.findMany({
    where: and(
      connected(onlinePayments.establishmentId),
      gt(onlinePayments.paidAt, ago(REFUND_MAX_AGE_MS)),
      or(
        and(
          eq(onlinePayments.refundStatus, "pending"),
          olderThan(onlinePayments.refundTriedAt, 10 * MINUTE)
        ),
        and(
          eq(onlinePayments.refundStatus, "failed"),
          olderThan(onlinePayments.refundTriedAt, REFUND_RETRY_MS)
        )
      )
    ),
    columns: { id: true },
    limit: 50,
  })
  await each(refunds, refund => settleRefund(refund.id, log), log)
}

/** Cobranças no cartão: novas, perto de vencer e canceladas pela metade. */
export async function reconcileAutoRenewals(log: FastifyBaseLogger) {
  const canceling = await db.query.onlineSubscriptions.findMany({
    where: and(
      eq(onlineSubscriptions.status, "canceling"),
      connected(onlineSubscriptions.establishmentId),
      olderThan(onlineSubscriptions.lastCheckedAt, 10 * MINUTE)
    ),
    limit: 50,
  })
  await each(
    canceling,
    async subscription => {
      await db
        .update(onlineSubscriptions)
        .set({ lastCheckedAt: new Date() })
        .where(eq(onlineSubscriptions.id, subscription.id))
      await settleCancellation(subscription, log)
    },
    log
  )

  const tomorrow = addDays(saoPauloDay(), 1)
  const active = await db
    .select({ id: onlineSubscriptions.id })
    .from(onlineSubscriptions)
    .leftJoin(
      clubMemberships,
      eq(onlineSubscriptions.membershipId, clubMemberships.id)
    )
    .where(
      and(
        inArray(onlineSubscriptions.status, [
          "pending",
          "authorized",
          "paused",
        ]),
        connected(onlineSubscriptions.establishmentId),
        or(
          // Ainda sem a primeira cobrança.
          and(
            isNull(onlineSubscriptions.membershipId),
            olderThan(onlineSubscriptions.lastCheckedAt, 10 * MINUTE)
          ),
          // Dia da cobrança.
          and(
            lte(clubMemberships.paidUntil, tomorrow),
            olderThan(onlineSubscriptions.lastCheckedAt, HOUR)
          ),
          olderThan(onlineSubscriptions.lastCheckedAt, DAY)
        )
      )
    )
    .limit(50)
  await each(active, ({ id }) => syncSubscription(id, log), log)

  // Começou a autorizar o cartão e desistiu.
  const abandoned = await db.query.onlineSubscriptions.findMany({
    where: and(
      eq(onlineSubscriptions.status, "pending"),
      lt(onlineSubscriptions.createdAt, ago(ORDER_EXPIRES_MS))
    ),
    columns: { id: true },
    limit: 50,
  })
  await each(abandoned, ({ id }) => cancelUnpaidSubscription(id, log), log)
}

/** Dias antes do vencimento em que o cliente é avisado. */
const NOTICE_DAYS = [3, 0]

const hourFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  hourCycle: "h23",
})

/**
 * Quem não paga no cartão automático recebe o link para pagar o próximo mês:
 * 3 dias antes e no dia do vencimento, em horário comercial.
 */
export async function sendRenewalNotices(log: FastifyBaseLogger) {
  const hour = Number(hourFormat.format(new Date()))
  if (hour < 9 || hour >= 20) return
  const today = saoPauloDay()
  for (const days of NOTICE_DAYS) {
    const day = addDays(today, days)
    const notice = `${day}:${days}`
    const due = await db
      .select({
        id: clubMemberships.id,
        customerId: customers.id,
        customerName: customers.name,
        phone: customers.phoneNumber,
        whatsappOptOut: customers.whatsappOptOut,
        planName: clubPlans.name,
        price: clubPlans.price,
        shopName: establishments.name,
        slug: establishments.slug,
      })
      .from(clubMemberships)
      .innerJoin(clubPlans, eq(clubMemberships.planId, clubPlans.id))
      .innerJoin(customers, eq(clubMemberships.customerId, customers.id))
      .innerJoin(
        establishments,
        eq(clubMemberships.establishmentId, establishments.id)
      )
      .where(
        and(
          eq(clubMemberships.status, "active"),
          eq(clubMemberships.autoRenew, false),
          eq(clubMemberships.paidUntil, day),
          or(
            isNull(clubMemberships.renewalNotice),
            // Uma vez por vencimento e por etapa.
            lt(clubMemberships.renewalNotice, day),
            and(
              gte(clubMemberships.renewalNotice, `${day}:${days + 1}`),
              lt(clubMemberships.renewalNotice, `${day}:9`)
            )
          ),
          eq(establishments.clubEnabled, true),
          eq(establishments.onlinePaymentEnabled, true),
          connected(clubMemberships.establishmentId),
          isNotNull(establishments.slug)
        )
      )
      .limit(100)
    await each(
      due,
      async row => {
        // Marca antes de enviar: nunca avisa duas vezes.
        await db
          .update(clubMemberships)
          .set({ renewalNotice: notice })
          .where(eq(clubMemberships.id, row.id))
        const url = `${env.FRONTEND_URL}/${row.slug}?aba=club`
        const when = days === 0 ? "vence hoje" : `vence em ${days} dias`
        const price = Number(row.price).toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        })
        await sendWebPush(
          [{ type: "customer", id: row.customerId }],
          {
            title: `Sua assinatura ${when}`,
            body: `${row.planName} em ${row.shopName}: ${price}. Toque para pagar o próximo mês.`,
            url,
            tag: `renovacao-${row.id}`,
          },
          log
        )
        if (row.whatsappOptOut === "all") return
        await sendWhatsAppMessage({
          phone: row.phone,
          message: `👑 *Sua assinatura ${when}*

Olá, ${row.customerName}! Para continuar com *${row.planName}* em *${row.shopName}*, pague o próximo mês (${price}) no Pix ou no cartão:

${url}

_Mensagem automática - Agendar_`,
        })
      },
      log
    )
  }
}

/** Liga as conferências do pagamento online (chamado no boot da API). */
export function startOnlinePaymentsJob(log: FastifyBaseLogger) {
  if (!mercadoPagoConfigured()) return
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    for (const task of [
      reconcileOnlinePayments,
      reconcileAutoRenewals,
      sendRenewalNotices,
    ]) {
      try {
        await task(log)
      } catch (err) {
        log.error(err, "Erro na conferência dos pagamentos online")
      }
    }
    running = false
  }
  setInterval(tick, MINUTE).unref()
  void tick()
}
