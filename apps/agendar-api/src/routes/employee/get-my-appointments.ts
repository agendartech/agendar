import { and, asc, eq, gte, lte, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  appointmentStatusValues,
  appointments,
  customers,
  services,
} from "@/db/schema"
import { employeeAuth } from "@/middlewares/employee-auth"
import { canSeeCustomerPhone } from "@/utils/employee-permissions"
import { reaisToCents } from "@/utils/price"

const appointmentStatusSchema = z.enum(appointmentStatusValues)

export async function getMyAppointments(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(employeeAuth)
    .get(
      "/employee/appointments",
      {
        schema: {
          tags: ["Employee Self"],
          summary: "List authenticated employee appointments",
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            page: z.coerce.number().min(1).default(1),
            perPage: z.coerce.number().min(1).max(100).default(10),
            startDate: z.string().optional(),
            endDate: z.string().optional(),
            status: appointmentStatusSchema.optional(),
          }),
          response: {
            200: z.object({
              appointments: z.array(
                z.object({
                  id: z.string(),
                  startTime: z.string(),
                  endTime: z.string(),
                  status: z.string(),
                  // Só no concluído, em centavos; 0 = assinatura, pacote ou
                  // brinde.
                  paidAmount: z.string().nullable(),
                  paymentType: z.string().nullable(),
                  service: z.object({
                    id: z.string(),
                    name: z.string(),
                    servicePrice: z.string(),
                  }),
                  customer: z.object({
                    id: z.string(),
                    name: z.string(),
                    phoneNumber: z.string(),
                  }),
                })
              ),
              total: z.number(),
            }),
          },
        },
      },
      async (request, reply) => {
        const { employeeId, establishmentId, employeePermissions } =
          await request.getCurrentEmployeeEstablishmentId()
        const { page, perPage, startDate, endDate, status } = request.query

        const offset = (page - 1) * perPage

        // Pelo dia do salão: das 21h em diante o `start_time` já é o dia
        // seguinte em UTC.
        const filters = [
          eq(appointments.establishmentId, establishmentId),
          eq(appointments.employeeId, employeeId),
          startDate && gte(appointments.date, startDate.slice(0, 10)),
          (endDate || startDate) &&
            lte(appointments.date, (endDate || startDate || "").slice(0, 10)),
          status && eq(appointments.status, status),
        ].filter(Boolean) as Parameters<typeof and>[0][]

        const [data, [{ count }]] = await Promise.all([
          db
            .select({
              id: appointments.id,
              startTime: appointments.startTime,
              endTime: appointments.endTime,
              status: appointments.status,
              paymentAmount: appointments.paymentAmount,
              paymentType: appointments.paymentType,
              service: {
                id: services.id,
                name: services.name,
                servicePrice: services.price,
              },
              customer: {
                id: customers.id,
                name: customers.name,
                phoneNumber: canSeeCustomerPhone(employeePermissions)
                  ? customers.phoneNumber
                  : sql<string>`''`,
              },
            })
            .from(appointments)
            .innerJoin(services, eq(appointments.serviceId, services.id))
            .innerJoin(customers, eq(appointments.customerId, customers.id))
            .where(and(...filters))
            .orderBy(asc(appointments.startTime), asc(appointments.id))
            .limit(perPage)
            .offset(offset),
          db
            .select({
              count: sql<number>`COUNT(*)`.mapWith(Number),
            })
            .from(appointments)
            .where(and(...filters)),
        ])

        return reply.send({
          appointments: data.map(app => ({
            id: app.id,
            startTime: app.startTime.toISOString(),
            endTime: app.endTime.toISOString(),
            status: app.status,
            paidAmount:
              app.status === "completed"
                ? reaisToCents(app.paymentAmount ?? "0")
                : null,
            paymentType: app.paymentType,
            service: {
              ...app.service,
              servicePrice: reaisToCents(app.service.servicePrice),
            },
            customer: app.customer,
          })),
          total: count,
        })
      }
    )
}
