import { inArray } from "drizzle-orm"
import type { FastifyBaseLogger } from "fastify"
import { messaging } from "@/clients/firebase"
import { sendWhatsAppMessage } from "@/clients/zapi"
import { db } from "@/db"
import { fcmTokens } from "@/db/schema"

export interface NewAppointmentNotice {
  appointmentId: string
  establishment: { id: string; name: string; ownerId: string }
  employee: { id: string; name: string } | null | undefined
  customer: { name: string; phoneNumber: string | null }
  serviceName: string
  /** Data e hora já formatadas para exibição, ex.: "20/12/2026 às 14:00". */
  when: string
  /** Agendamento feito com sessão de pacote. */
  usingPackage?: boolean
}

/**
 * Avisa todo mundo de um agendamento novo feito pelo link público:
 * - o dono (push no app do celular, registrado com o id do partner);
 * - o profissional escolhido (push no app, registrado com o id do employee);
 * - o cliente (confirmação por WhatsApp).
 *
 * No painel web, o aviso com som e notificação do navegador vem de
 * `GET /establishments/appointments/recent`.
 *
 * Fire-and-forget: nunca lança, só registra erros no log.
 */
export async function notifyNewAppointment(
  notice: NewAppointmentNotice,
  log: FastifyBaseLogger
) {
  try {
    await Promise.all([sendPushes(notice, log), sendWhatsApp(notice, log)])
  } catch (err) {
    log.error(err, "Erro ao avisar agendamento novo")
  }
}

async function sendPushes(
  notice: NewAppointmentNotice,
  log: FastifyBaseLogger
) {
  const { establishment, employee, customer, serviceName, when } = notice

  // Tokens antigos podem ter sido salvos com o id do estabelecimento.
  const ownerIds = [establishment.ownerId, establishment.id]
  const userIds = employee ? [...ownerIds, employee.id] : ownerIds

  const tokens = await db.query.fcmTokens.findMany({
    where: inArray(fcmTokens.userId, userIds),
  })
  if (tokens.length === 0) return

  const data = {
    type: "new_appointment",
    appointmentId: notice.appointmentId,
    establishmentId: establishment.id,
    customerName: customer.name,
    service: serviceName,
    date: when,
  }

  const sent = new Set<string>()
  await Promise.all(
    tokens.map(async record => {
      if (sent.has(record.token)) return
      sent.add(record.token)

      const isEmployee = employee && record.userId === employee.id
      const title = isEmployee
        ? "Novo agendamento para você"
        : `Novo agendamento em ${establishment.name}`
      const body = isEmployee
        ? `${customer.name} agendou ${serviceName} para ${when}.`
        : `${customer.name} agendou ${serviceName}${
            employee ? ` com ${employee.name}` : ""
          } para ${when}.`

      try {
        await messaging.send({
          token: record.token,
          notification: { title, body },
          data,
        })
      } catch (err) {
        log.error(err, "Erro ao enviar notificação FCM")
      }
    })
  )
}

async function sendWhatsApp(
  notice: NewAppointmentNotice,
  log: FastifyBaseLogger
) {
  const { customer, establishment, employee, serviceName, when } = notice
  if (!customer.phoneNumber) return

  const message = `✅ *Agendamento Confirmado!*

Olá, ${customer.name}!

Seu agendamento foi confirmado:

📍 *${establishment.name}*
💇 *Serviço:* ${serviceName}${notice.usingPackage ? " (pacote)" : ""}
👤 *Profissional:* ${employee?.name ?? "A definir"}
📅 *Data:* ${when}

Qualquer dúvida, entre em contato conosco.

_Mensagem automática - Agendar_`

  try {
    await sendWhatsAppMessage({ phone: customer.phoneNumber, message })
  } catch (err) {
    log.error(err, "Erro ao enviar WhatsApp")
  }
}
