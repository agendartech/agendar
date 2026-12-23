import { addMinutes } from "date-fns"
import { and, eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import { z } from "zod"
import { db } from "@/db"
import {
  appointments,
  customers,
  employeeServices,
  employees,
  establishments,
  services,
} from "@/db/schema"
import { customerAuth } from "@/middlewares/customer-auth"
import { getClubCoverage } from "@/routes/club/coverage"
import {
  findScheduleConflict,
  formatAppointmentDateTime,
  lockEmployeeSchedule,
} from "@/utils/appointment-conflicts"
import { findBookingProblem, utcTimeOnLocalDay } from "@/utils/business-hours"
import { notifyNewAppointment } from "@/utils/notify-new-appointment"
import { findCoveringPackage } from "@/utils/package-coverage"
import { customerHeaderSchema } from "@/utils/schemas/headers"

export async function createAppointment(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(customerAuth)

    typedApp.post(
      "/appointments",
      {
        schema: {
          tags: ["Appointments"],
          headers: customerHeaderSchema,
          summary: "Create a new appointment",
          body: z.object({
            employeeId: z.string().uuid(),
            serviceId: z.string().uuid(),
            date: z.coerce.date(),
            startTime: z.coerce.string({ message: "Horário inválido" }), // 12:00:00
          }),
          response: {
            404: z.object({ message: z.string() }),
            201: z.object({ id: z.string().uuid() }),
            400: z.object({ message: z.string() }),
            409: z.object({ message: z.string() }),
          },
        },
      },
      async (request, reply) => {
        const { employeeId, serviceId, date, startTime } = request.body
        const { customerId, establishmentId } =
          await request.getCurrentCustomerEstablishmentId()

        const customer = await db.query.customers.findFirst({
          where: eq(customers.id, customerId),
        })
        if (!customer) {
          return reply.status(404).send({ message: "Cliente não encontrado" })
        }

        const establishment = await db.query.establishments.findFirst({
          where: eq(establishments.id, establishmentId),
        })
        if (!establishment) {
          return reply
            .status(404)
            .send({ message: "Estabelecimento não encontrado" })
        }

        const relation = await db.query.employeeServices.findFirst({
          where: and(
            eq(employeeServices.employeeId, employeeId),
            eq(employeeServices.serviceId, serviceId)
          ),
        })
        if (!relation) {
          return reply
            .status(400)
            .send({ message: "Funcionário não presta este serviço" })
        }

        const service = await db.query.services.findFirst({
          where: eq(services.id, serviceId),
          columns: {
            durationInMinutes: true,
            name: true,
            establishmentId: true,
          },
        })
        if (!service || service.establishmentId !== establishmentId) {
          return reply.status(400).send({ message: "Serviço inválido" })
        }

        const employee = await db.query.employees.findFirst({
          where: eq(employees.id, employeeId),
          columns: { name: true, establishmentId: true },
        })
        if (employee?.establishmentId !== establishmentId) {
          return reply.status(400).send({ message: "Profissional inválido" })
        }

        const formattedDate = date.toISOString().slice(0, 10)
        const duration = service.durationInMinutes
        const startDatetime = utcTimeOnLocalDay(formattedDate, startTime)
        const endTime = addMinutes(startDatetime, duration)

        const problem = await findBookingProblem(db, {
          establishmentId,
          day: formattedDate,
          start: startDatetime,
          end: endTime,
        })
        if (problem) return reply.status(400).send({ message: problem })

        const result = await db.transaction(async tx => {
          await lockEmployeeSchedule(tx, employeeId)

          const conflict = await findScheduleConflict(tx, {
            employeeId,
            establishmentId,
            start: startDatetime,
            end: endTime,
          })
          if (conflict) return { conflict, appointment: null }

          // Serviço que está num pacote do cliente sai do saldo do pacote
          // (descontado ao fechar a comanda). Pacote comprado e ainda não
          // pago também prende: a comanda cobra o pacote na primeira sessão.
          // Assinatura ativa que cobre o serviço vem antes do pacote.
          const club = await getClubCoverage(tx, {
            establishmentId,
            customerId,
            day: formattedDate,
          })
          const clubCovers =
            !!club?.covered &&
            (club.serviceIds === null || club.serviceIds.includes(serviceId))
          const coveringPackage = clubCovers
            ? null
            : await findCoveringPackage(tx, { customerId, serviceId })

          const [created] = await tx
            .insert(appointments)
            .values({
              employeeId,
              serviceId,
              customerId,
              startTime: startDatetime,
              endTime,
              date: formattedDate,
              establishmentId,
              customerServicePackageId: coveringPackage?.id ?? null,
            })
            .returning({ id: appointments.id, date: appointments.date })

          return { conflict: null, appointment: created }
        })

        const { conflict, appointment } = result
        if (conflict !== null) {
          return reply.status(409).send({ message: conflict })
        }
        const displayDate = formatAppointmentDateTime(date, startTime)

        // 🔥 envia resposta primeiro
        reply.status(201).send({ id: appointment.id })

        // 🔔 avisa dono, profissional (push) e cliente (WhatsApp)
        notifyNewAppointment(
          {
            appointmentId: appointment.id,
            establishment,
            employee: employee ? { id: employeeId, name: employee.name } : null,
            customer,
            serviceName: service.name,
            when: displayDate.full,
          },
          request.log
        )
      }
    )
  })
}
