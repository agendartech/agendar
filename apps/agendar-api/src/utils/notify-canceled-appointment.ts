import { format } from "date-fns"
import { eq } from "drizzle-orm"
import type { FastifyBaseLogger } from "fastify"
import { db } from "@/db"
import {
  appointments,
  customers,
  employees,
  establishments,
  services,
} from "@/db/schema"
import { env } from "@/env"
import { sendAppPush } from "@/utils/app-push"
import { sendWebPush } from "@/utils/web-push"

/**
 * Avisa o dono e o profissional de que o cliente cancelou pelo link e o
 * horário ficou livre: app do celular (FCM) e navegador (Web Push).
 *
 * Fire-and-forget: nunca lança, só registra erros no log.
 */
export async function notifyCanceledAppointment(
  appointmentId: string,
  log: FastifyBaseLogger
) {
  try {
    const [appointment] = await db
      .select({
        startTime: appointments.startTime,
        establishment: {
          id: establishments.id,
          name: establishments.name,
          ownerId: establishments.ownerId,
        },
        employee: { id: employees.id, name: employees.name },
        customerName: customers.name,
        serviceName: services.name,
      })
      .from(appointments)
      .innerJoin(
        establishments,
        eq(establishments.id, appointments.establishmentId)
      )
      .innerJoin(employees, eq(employees.id, appointments.employeeId))
      .innerJoin(customers, eq(customers.id, appointments.customerId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(eq(appointments.id, appointmentId))
    if (!appointment) return
    const { establishment, employee, customerName, serviceName } = appointment

    // Hora de Brasília, sem depender do fuso do servidor.
    const when = format(
      new Date(
        appointment.startTime.toLocaleString("en-US", {
          timeZone: "America/Sao_Paulo",
        })
      ),
      "dd/MM/yyyy 'às' HH:mm"
    )
    const forEmployee = {
      title: "Agendamento cancelado",
      body: `${customerName} cancelou ${serviceName} de ${when}. O horário ficou livre.`,
    }
    const forOwner = {
      title: `Agendamento cancelado em ${establishment.name}`,
      body: `${customerName} cancelou ${serviceName} com ${employee.name} de ${when}. O horário ficou livre.`,
    }

    await Promise.all([
      sendAppPush(
        // Tokens antigos podem ter sido salvos com o id do estabelecimento.
        [establishment.ownerId, establishment.id, employee.id],
        userId => (userId === employee.id ? forEmployee : forOwner),
        {
          type: "canceled_appointment",
          appointmentId,
          establishmentId: establishment.id,
        },
        log
      ),
      sendWebPush(
        [
          { type: "partner", id: establishment.ownerId },
          { type: "employee", id: employee.id },
        ],
        subscription => ({
          ...(subscription.ownerType === "employee" ? forEmployee : forOwner),
          url: `${env.FRONTEND_URL}/app/agenda`,
          tag: `cancelamento-${appointmentId}`,
        }),
        log
      ),
    ])
  } catch (err) {
    log.error(err, "Erro ao avisar cancelamento")
  }
}
