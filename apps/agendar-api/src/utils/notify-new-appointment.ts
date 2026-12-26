import type { FastifyBaseLogger } from "fastify"
import { env } from "@/env"
import { sendAppPush } from "@/utils/app-push"
import { sendAppointmentMessage } from "@/utils/customer-messages"
import { sendWebPush } from "@/utils/web-push"

export interface NewAppointmentNotice {
  appointmentId: string
  establishment: { id: string; name: string; ownerId: string; slug?: string }
  employee: { id: string; name: string } | null | undefined
  customer: { id?: string; name: string; phoneNumber: string | null }
  serviceName: string
  /** Data e hora já formatadas para exibição, ex.: "20/12/2026 às 14:00". */
  when: string
}

/**
 * Avisa todo mundo de um agendamento novo feito pelo link público:
 * - o dono (push no app do celular, registrado com o id do partner);
 * - o profissional escolhido (push no app, registrado com o id do employee);
 * - o cliente (confirmação por WhatsApp, se a loja não desligou);
 * - quem ativou os avisos no navegador (Web Push): dono, profissional
 *   escolhido e o próprio cliente.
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
    await Promise.all([
      sendPushes(notice, log),
      sendAppointmentMessage("confirmation", notice.appointmentId, log),
      sendBrowserPushes(notice, log),
    ])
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

  await sendAppPush(
    userIds,
    userId =>
      userId === employee?.id
        ? {
            title: "Novo agendamento para você",
            body: `${customer.name} agendou ${serviceName} para ${when}.`,
          }
        : {
            title: `Novo agendamento em ${establishment.name}`,
            body: `${customer.name} agendou ${serviceName}${
              employee ? ` com ${employee.name}` : ""
            } para ${when}.`,
          },
    {
      type: "new_appointment",
      appointmentId: notice.appointmentId,
      establishmentId: establishment.id,
      customerName: customer.name,
      service: serviceName,
      date: when,
    },
    log
  )
}

async function sendBrowserPushes(
  notice: NewAppointmentNotice,
  log: FastifyBaseLogger
) {
  const { establishment, employee, customer, serviceName, when } = notice
  const tag = `agendamento-${notice.appointmentId}`
  const panelUrl = `${env.FRONTEND_URL}/app/agenda`

  await sendWebPush(
    [
      { type: "partner", id: establishment.ownerId },
      ...(employee ? [{ type: "employee" as const, id: employee.id }] : []),
      ...(customer.id ? [{ type: "customer" as const, id: customer.id }] : []),
    ],
    subscription => {
      if (subscription.ownerType === "customer") {
        return {
          title: "Agendamento confirmado ✅",
          body: `${serviceName} em ${establishment.name}${
            employee ? ` com ${employee.name}` : ""
          }, ${when}.`,
          url: establishment.slug
            ? `${env.FRONTEND_URL}/${establishment.slug}`
            : env.FRONTEND_URL,
          tag,
        }
      }
      if (subscription.ownerType === "employee") {
        return {
          title: "Novo agendamento para você",
          body: `${customer.name} agendou ${serviceName} para ${when}.`,
          url: panelUrl,
          tag,
        }
      }
      return {
        title: `Novo agendamento em ${establishment.name}`,
        body: `${customer.name} agendou ${serviceName}${
          employee ? ` com ${employee.name}` : ""
        } para ${when}.`,
        url: panelUrl,
        tag,
      }
    },
    log
  )
}
