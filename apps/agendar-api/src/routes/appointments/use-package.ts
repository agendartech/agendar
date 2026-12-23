import { addMinutes } from "date-fns"
import { and, eq, gt, isNull, or } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import { z } from "zod"
import { db } from "@/db"
import {
  appointments,
  customerServicePackages,
  customers,
  employeeServices,
  employees,
  establishments,
  packageItems,
  packages,
} from "@/db/schema"
import { customerAuth } from "@/middlewares/customer-auth"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import {
  findScheduleConflict,
  formatAppointmentDateTime,
  lockEmployeeSchedule,
} from "@/utils/appointment-conflicts"
import { findBookingProblem, utcTimeOnLocalDay } from "@/utils/business-hours"
import { notifyNewAppointment } from "@/utils/notify-new-appointment"
import { customerHeaderSchema } from "@/utils/schemas/headers"

export const createAppointmentSchema = z.object({
  employeeId: z.string().uuid(),
  packageId: z.string().uuid(),
  date: z.coerce.date(),
  startTime: z.coerce.string({ message: "Horário inválido" }),
})

export async function createAppointmentUsingPackage(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(customerAuth)

    typedApp.post(
      "/appointments/use-package",
      {
        schema: {
          tags: ["Appointments"],
          summary: "Create appointment using service package",
          headers: customerHeaderSchema,
          body: createAppointmentSchema,
          response: {
            204: z.null(),
            400: z.object({
              message: z.string(),
            }),
            409: z.object({
              message: z.string(),
            }),
          },
        },
      },
      async (request, reply) => {
        const { customerId, establishmentId } =
          await request.getCurrentCustomerEstablishmentId()
        const { employeeId, date, packageId, startTime } = request.body

        const pack = await db.query.packages.findFirst({
          where: eq(packages.id, packageId),
          with: {
            packageItems: true,
          },
        })

        if (!pack || pack.establishmentId !== establishmentId) {
          throw new BadRequestError("Pacote não encontrado")
        }

        const packageItem = pack.packageItems.shift()
        if (!packageItem) {
          throw new Error("Item do pacote não encontrado")
        }

        const serviceId = packageItem.serviceId

        const employee = await db.query.employees.findFirst({
          where: eq(employees.id, employeeId),
        })

        if (!employee || employee.establishmentId !== establishmentId) {
          throw new BadRequestError("Funcionário não encontrado")
        }

        const employeeService = await db.query.employeeServices.findFirst({
          where: and(
            eq(employeeServices.employeeId, employeeId),
            eq(employeeServices.serviceId, serviceId)
          ),
          with: {
            service: true,
          },
        })

        if (!employeeService) {
          throw new Error("Serviço não encontrado para o funcionário")
        }

        const formattedDate = date.toISOString().slice(0, 10)
        const duration = employeeService.service.durationInMinutes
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
          if (conflict) {
            return { status: 409 as const, message: conflict }
          }

          const validPackages = await tx
            .select({
              id: customerServicePackages.id,
              totalSessions: customerServicePackages.totalSessions,
              servicePackageId: customerServicePackages.servicePackageId,
            })
            .from(customerServicePackages)
            .innerJoin(
              packages,
              eq(packages.id, customerServicePackages.servicePackageId)
            )
            .innerJoin(packageItems, eq(packageItems.packageId, packages.id))
            .where(
              and(
                eq(customerServicePackages.customerId, customerId),
                gt(customerServicePackages.remainingSessions, 0),
                eq(packageItems.serviceId, serviceId),
                or(
                  isNull(customerServicePackages.expiresAt),
                  gt(customerServicePackages.expiresAt, new Date())
                )
              )
            )
            .orderBy(customerServicePackages.purchasedAt)

          let selectedPackage = null
          let packageIdForNewLink = null

          // Busca um pacote que ainda tenha slots disponíveis para agendamento
          for (const pkg of validPackages) {
            // Guarda o packageId para criar um novo link se necessário
            if (!packageIdForNewLink) {
              packageIdForNewLink = pkg.servicePackageId
            }

            // Conta quantos agendamentos NÃO CANCELADOS já estão reservados com este pacote
            const reservedAppointments = await tx
              .select()
              .from(appointments)
              .where(
                and(
                  eq(appointments.customerServicePackageId, pkg.id),
                  or(
                    eq(appointments.status, "scheduled"),
                    eq(appointments.status, "completed")
                  )
                )
              )

            // Se ainda há slots disponíveis neste pacote, seleciona ele
            if (reservedAppointments.length < pkg.totalSessions) {
              selectedPackage = pkg
              break
            }
          }

          // Se nenhum pacote existente tem slots disponíveis, cria um novo link
          if (!selectedPackage) {
            if (!packageIdForNewLink) {
              return {
                status: 400 as const,
                message: "No valid package available for this service.",
              }
            }

            // Busca o package original para calcular totalSessions
            const packageRecord = await tx.query.packages.findFirst({
              where: eq(packages.id, packageIdForNewLink),
              with: {
                packageItems: true,
              },
            })

            if (!packageRecord) {
              return { status: 400 as const, message: "Package not found." }
            }

            const totalSessions = packageRecord.packageItems.reduce(
              (total, item) => total + item.quantity,
              0
            )

            // Cria um novo customerServicePackage
            const [newCustomerPackage] = await tx
              .insert(customerServicePackages)
              .values({
                customerId,
                servicePackageId: packageIdForNewLink,
                totalSessions,
                remainingSessions: totalSessions,
                paid: false,
              })
              .returning({
                id: customerServicePackages.id,
                totalSessions: customerServicePackages.totalSessions,
              })

            selectedPackage = newCustomerPackage
          }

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
              customerServicePackageId: selectedPackage.id,
            })
            .returning({ id: appointments.id })

          return { created }
        })

        if (!("created" in result)) {
          return reply.status(result.status).send({ message: result.message })
        }

        reply.status(204).send(null)

        // 🔔 avisa dono, profissional (push) e cliente (WhatsApp)
        const [establishment, customer] = await Promise.all([
          db.query.establishments.findFirst({
            where: eq(establishments.id, establishmentId),
            columns: { id: true, name: true, ownerId: true, slug: true },
          }),
          db.query.customers.findFirst({
            where: eq(customers.id, customerId),
            columns: { id: true, name: true, phoneNumber: true },
          }),
        ])
        if (establishment && customer && result.created) {
          notifyNewAppointment(
            {
              appointmentId: result.created.id,
              establishment,
              employee: { id: employee.id, name: employee.name },
              customer,
              serviceName: employeeService.service.name,
              when: formatAppointmentDateTime(date, startTime).full,
              usingPackage: true,
            },
            request.log
          )
        }
      }
    )
  })
}
