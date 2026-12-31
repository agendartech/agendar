// routes/dashboard/list-appointments.ts

import { and, asc, eq, gte, lte, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  appointmentStatusValues,
  appointments,
  customerServicePackages,
  customers,
  employees,
  packages,
  services,
} from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { canSeeCustomerPhone } from "@/utils/employee-permissions"

const appointmentStatusSchema = z.enum(appointmentStatusValues)

export async function listAppointments(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      "/establishments/appointments",
      {
        schema: {
          tags: ["Dashboard"],
          summary: "Listar agendamentos com filtros e paginação",
          querystring: z.object({
            page: z.coerce.number().min(1).default(1),
            perPage: z.coerce.number().min(1).max(500).default(10),
            startDate: z.string().optional(),
            endDate: z.string().optional(),
            status: appointmentStatusSchema.optional(),
            employeeId: z.string().uuid().optional(),
            serviceId: z.string().uuid().optional(),
            customerId: z.string().uuid().optional(),
          }),
          response: {
            200: z.object({
              appointments: z.array(
                z.object({
                  id: z.string(),
                  startTime: z.string(),
                  endTime: z.string(),
                  status: z.string(),
                  serviceDoneAt: z.string().nullable(),
                  // Só o dono recebe quem cancelou e o motivo.
                  cancellation: z
                    .object({
                      at: z.string(),
                      by: z.string(),
                      reason: z.string().nullable(),
                    })
                    .nullable(),
                  service: z.object({
                    id: z.string(),
                    name: z.string(),
                    servicePrice: z.string(),
                  }),
                  professional: z.object({
                    id: z.string(),
                    name: z.string(),
                    color: z.string(),
                  }),
                  customer: z.object({
                    id: z.string(),
                    name: z.string(),
                    phoneNumber: z.string(),
                  }),
                  package: z
                    .object({
                      id: z.string(),
                      name: z.string(),
                      remainingSessions: z.number(),
                      totalSessions: z.number(),
                      description: z.string().nullable(),
                      price: z.string(),
                      paid: z.boolean(),
                    })
                    .nullable(),
                })
              ),
              total: z.number(),
            }),
          },
        },
      },
      async (request, reply) => {
        const {
          establishmentId,
          employeeId: currentEmployeeId,
          actorEmployeeId,
          employeePermissions,
        } = await request.getCurrentEstablishmentId()
        const {
          page,
          perPage,
          startDate,
          endDate,
          status,
          serviceId,
          customerId,
        } = request.query
        const employeeId = currentEmployeeId ?? request.query.employeeId

        const showPhone = canSeeCustomerPhone(employeePermissions)

        const offset = (page - 1) * perPage

        // Pelo dia do salão: das 21h em diante o `start_time` já é o dia
        // seguinte em UTC.
        const filters = [
          eq(appointments.establishmentId, establishmentId),
          startDate && gte(appointments.date, startDate.slice(0, 10)),
          (endDate || startDate) &&
            lte(appointments.date, (endDate || startDate || "").slice(0, 10)),
          status && eq(appointments.status, status),
          employeeId && eq(appointments.employeeId, employeeId),
          serviceId && eq(appointments.serviceId, serviceId),
          customerId && eq(appointments.customerId, customerId),
        ].filter(Boolean) as Parameters<typeof and>[0][]

        const [data, [{ count }]] = await Promise.all([
          db
            .select({
              id: appointments.id,
              startTime: appointments.startTime,
              endTime: appointments.endTime,
              status: appointments.status,
              serviceDoneAt: appointments.serviceDoneAt,
              canceledAt: appointments.canceledAt,
              canceledBy: appointments.canceledBy,
              cancelReason: appointments.cancelReason,
              service: {
                id: services.id,
                name: services.name,
                servicePrice: services.price,
              },
              professional: {
                id: employees.id,
                name: employees.name,
                color: employees.color,
              },
              customer: {
                id: customers.id,
                name: customers.name,
                // Excluído não tem celular (utils/archive.ts).
                phoneNumber: sql<string>`CASE WHEN ${customers.deletedAt} IS NULL AND ${showPhone}::boolean THEN ${customers.phoneNumber} ELSE '' END`,
              },
              customerServicePackageId: appointments.customerServicePackageId,
              package: {
                id: packages.id,
                name: packages.name,
                description: packages.description,
                price: packages.price,
              },
              packageData: {
                id: customerServicePackages.id,
                remainingSessions: customerServicePackages.remainingSessions,
                totalSessions: customerServicePackages.totalSessions,
                paid: customerServicePackages.paid,
              },
            })
            .from(appointments)
            .innerJoin(services, eq(appointments.serviceId, services.id))
            .innerJoin(employees, eq(appointments.employeeId, employees.id))
            .innerJoin(customers, eq(appointments.customerId, customers.id))
            .leftJoin(
              customerServicePackages,
              eq(
                appointments.customerServicePackageId,
                customerServicePackages.id
              )
            )
            .leftJoin(
              packages,
              eq(customerServicePackages.servicePackageId, packages.id)
            )
            .where(and(...filters))
            .orderBy(asc(appointments.startTime))
            .limit(perPage)
            .offset(offset),
          db
            .select({
              count: sql<number>`COUNT(*)`.mapWith(Number),
            })
            .from(appointments)
            .where(and(...filters)),
        ])

        const response = {
          appointments: data.map(app => ({
            id: app.id,
            startTime: app.startTime.toISOString(),
            endTime: app.endTime.toISOString(),
            status: app.status,
            serviceDoneAt: app.serviceDoneAt?.toISOString() ?? null,
            cancellation:
              !actorEmployeeId && app.canceledAt && app.canceledBy
                ? {
                    at: app.canceledAt.toISOString(),
                    by: app.canceledBy,
                    reason: app.cancelReason,
                  }
                : null,
            service: app.service,
            professional: app.professional,
            customer: app.customer,
            package:
              app.customerServicePackageId &&
              app.package?.id &&
              app.packageData?.id
                ? {
                    id: app.package.id,
                    name: app.package.name,
                    description: app.package.description,
                    price: app.package.price,
                    remainingSessions: app.packageData.remainingSessions,
                    totalSessions: app.packageData.totalSessions,
                    paid: app.packageData.paid,
                  }
                : null,
          })),
          total: Number(count),
        }

        return reply.send(response)
      }
    )
}
