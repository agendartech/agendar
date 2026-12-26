import { and, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm"
import type { FastifyBaseLogger } from "fastify"
import { db } from "@/db"
import {
  customerMessages,
  customers,
  establishments,
  subscriptions,
} from "@/db/schema"
import { env } from "@/env"
import { localDayOf } from "@/utils/business-hours"
import { sendBirthdayMessage } from "@/utils/customer-messages"

const CHECK_EVERY_MS = 60 * 1000
/** Poucos por minuto: envio em rajada é o que mais bloqueia número. */
const PER_CHECK = 5

const hourFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  hourCycle: "h23",
})

/** Dias ("MM-DD") comemorados hoje: 29/02 cai em 28/02 fora do bissexto. */
export function birthdaysOn(day: string) {
  const year = Number(day.slice(0, 4))
  const leap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1
  const today = day.slice(5)
  return today === "02-28" && !leap ? ["02-28", "02-29"] : [today]
}

/**
 * Parabéns no WhatsApp, das 9h às 20h, para lojas que ligaram a mensagem e
 * estão com o plano em dia. Marca o ano antes de enviar: nunca repete.
 */
export async function sendBirthdayMessages(
  log: FastifyBaseLogger,
  now = new Date()
) {
  if (!env.ZAPI) return
  const hour = Number(hourFormat.format(now))
  if (hour < 9 || hour >= 20) return
  const day = localDayOf(now)
  const year = Number(day.slice(0, 4))

  const notSentThisYear = or(
    isNull(customers.birthdayMessageYear),
    lt(customers.birthdayMessageYear, year)
  )
  const due = await db
    .select({ id: customers.id })
    .from(customers)
    .innerJoin(establishments, eq(customers.establishmentId, establishments.id))
    .innerJoin(
      customerMessages,
      and(
        eq(customerMessages.establishmentId, establishments.id),
        eq(customerMessages.kind, "birthday"),
        eq(customerMessages.enabled, true)
      )
    )
    .innerJoin(
      subscriptions,
      eq(subscriptions.partnerId, establishments.ownerId)
    )
    .where(
      and(
        inArray(
          sql`to_char(${customers.birthDate}, 'MM-DD')`,
          birthdaysOn(day)
        ),
        notSentThisYear,
        isNull(customers.whatsappOptOut),
        isNull(customers.deletedAt),
        eq(establishments.active, true),
        inArray(subscriptions.status, ["active", "trialing"]),
        gt(subscriptions.currentPeriodEnd, now)
      )
    )
    .limit(PER_CHECK)

  for (const { id } of due) {
    try {
      const claimed = await db
        .update(customers)
        .set({ birthdayMessageYear: year })
        .where(and(eq(customers.id, id), notSentThisYear))
        .returning({ id: customers.id })
      if (claimed.length > 0) await sendBirthdayMessage(id)
    } catch (err) {
      log.error(err, "Erro ao enviar mensagem de aniversário")
    }
  }
}

/** Liga os parabéns automáticos (chamado no boot da API). */
export function startBirthdayMessages(log: FastifyBaseLogger) {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      await sendBirthdayMessages(log)
    } catch (err) {
      log.error(err, "Erro ao procurar aniversariantes")
    } finally {
      running = false
    }
  }
  setInterval(tick, CHECK_EVERY_MS).unref()
  void tick()
}
