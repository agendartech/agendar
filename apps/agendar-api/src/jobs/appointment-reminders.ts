import { and, eq, gt, isNull, lte, sql } from "drizzle-orm"
import type { FastifyBaseLogger } from "fastify"
import { sendWhatsAppMessage } from "@/clients/zapi"
import { db } from "@/db"
import { appointments, establishments } from "@/db/schema"
import { env } from "@/env"
import { sendWebPush } from "@/utils/web-push"

/** Quanto antes do horário o lembrete sai. */
const REMINDER_BEFORE_MS = 60 * 60 * 1000
/** De quanto em quanto tempo procura agendamentos para lembrar. */
const CHECK_EVERY_MS = 60 * 1000
/**
 * Agendamento feito em cima da hora (menos que isto antes do horário) não
 * ganha lembrete: a confirmação acabou de chegar.
 */
const MIN_NOTICE_MS = 70 * 60 * 1000

const hourFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
})

/**
 * Lembrete 1 hora antes do atendimento: aviso no celular (Web Push) para o
 * cliente e para o profissional, e WhatsApp para o cliente (se a Z-API
 * estiver configurada). Marca `reminder_sent_at` antes de enviar, num UPDATE
 * só, para nunca lembrar duas vezes (nem com mais de uma instância da API).
 */
export async function sendDueReminders(log: FastifyBaseLogger) {
  const now = new Date()
  const due = await db
    .update(appointments)
    .set({ reminderSentAt: now })
    .where(
      and(
        eq(appointments.status, "scheduled"),
        isNull(appointments.reminderSentAt),
        gt(appointments.startTime, now),
        lte(
          appointments.startTime,
          new Date(now.getTime() + REMINDER_BEFORE_MS)
        ),
        sql`${appointments.startTime} - ${appointments.createdAt} >= ${`${MIN_NOTICE_MS / 1000} seconds`}::interval`
      )
    )
    .returning({ id: appointments.id })

  for (const { id } of due) {
    try {
      await remind(id, log)
    } catch (err) {
      log.error(err, "Erro ao enviar lembrete de agendamento")
    }
  }
}

async function remind(appointmentId: string, log: FastifyBaseLogger) {
  const appointment = await db.query.appointments.findFirst({
    where: eq(appointments.id, appointmentId),
    with: { customer: true, employee: true, service: true },
  })
  if (!appointment) return
  const establishment = await db.query.establishments.findFirst({
    where: eq(establishments.id, appointment.establishmentId),
    columns: { name: true, slug: true },
  })
  if (!establishment) return

  const { customer, employee, service } = appointment
  const hour = hourFormat.format(appointment.startTime)
  const tag = `lembrete-${appointment.id}`

  await sendWebPush(
    [
      { type: "customer", id: customer.id },
      { type: "employee", id: employee.id },
    ],
    subscription =>
      subscription.ownerType === "customer"
        ? {
            title: "Seu horário é daqui a 1 hora ⏰",
            body: `${service.name} em ${establishment.name} com ${employee.name}, hoje às ${hour}.`,
            url: establishment.slug
              ? `${env.FRONTEND_URL}/${establishment.slug}`
              : env.FRONTEND_URL,
            tag,
          }
        : {
            title: "Próximo atendimento em 1 hora",
            body: `${customer.name} · ${service.name} às ${hour}.`,
            url: `${env.FRONTEND_URL}/app/agenda`,
            tag,
          },
    log
  )

  if (customer.phoneNumber) {
    try {
      await sendWhatsAppMessage({
        phone: customer.phoneNumber,
        message: `⏰ *Lembrete do seu horário*

Olá, ${customer.name}! Seu atendimento é daqui a 1 hora:

📍 *${establishment.name}*
💇 *Serviço:* ${service.name}
👤 *Profissional:* ${employee.name}
🕐 *Hoje às ${hour}*

Até já!

_Mensagem automática - Agendar_`,
      })
    } catch (err) {
      log.error(err, "Erro ao enviar lembrete por WhatsApp")
    }
  }
}

/** Liga a verificação periódica dos lembretes (chamado no boot da API). */
export function startAppointmentReminders(log: FastifyBaseLogger) {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      await sendDueReminders(log)
    } catch (err) {
      log.error(err, "Erro ao procurar lembretes de agendamento")
    } finally {
      running = false
    }
  }
  setInterval(tick, CHECK_EVERY_MS).unref()
  void tick()
}
