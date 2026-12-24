import { and, asc, eq, gte, lte, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  appointments,
  customers,
  employees,
  establishments,
  paymentTypeValues,
  services,
} from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { commissionSql } from "@/utils/commission-sql"

/**
 * Atendimentos concluídos de um profissional no período, um por linha, com o
 * valor e a comissão. Os totais usam a mesma conta de `employee-revenue` e
 * `employee-commission`, para baterem com os gráficos.
 */
export async function getEmployeeServices(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      "/establishments/employee-services",
      {
        schema: {
          tags: ["Dashboard"],
          summary: "Serviços e comissões de um profissional no período",
          querystring: z.object({
            employeeId: z.string().uuid(),
            startDate: z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato deve ser YYYY-MM-DD"),
            endDate: z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato deve ser YYYY-MM-DD"),
          }),
          response: {
            200: z.object({
              establishment: z.string(),
              // Do profissional, para enviar a planilha pelo WhatsApp.
              phone: z.string().nullable(),
              items: z.array(
                z.object({
                  id: z.string().uuid(),
                  date: z.string(),
                  service: z.string(),
                  customer: z.string(),
                  paymentType: z.enum(paymentTypeValues).nullable(),
                  revenueInCents: z.number(),
                  commissionInCents: z.number(),
                })
              ),
              totalRevenueInCents: z.number(),
              totalCommissionInCents: z.number(),
            }),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { employeeId, startDate, endDate } = request.query

        if (endDate < startDate) {
          throw new BadRequestError(
            "endDate deve ser maior ou igual a startDate"
          )
        }

        const [employee] = await db
          .select({
            phone: employees.phone,
            establishment: establishments.name,
          })
          .from(employees)
          .innerJoin(
            establishments,
            eq(employees.establishmentId, establishments.id)
          )
          .where(
            and(
              eq(employees.id, employeeId),
              eq(employees.establishmentId, establishmentId)
            )
          )

        if (!employee) {
          throw new BadRequestError("Profissional não encontrado")
        }

        const rows = await db
          .select({
            id: appointments.id,
            date: appointments.date,
            service: services.name,
            customer: customers.name,
            paymentType: appointments.paymentType,
            revenue: sql<string>`COALESCE(${appointments.paymentAmount}, 0) * 100`,
            commission: sql<string>`${commissionSql} * 100`,
          })
          .from(appointments)
          .innerJoin(services, eq(appointments.serviceId, services.id))
          .innerJoin(customers, eq(appointments.customerId, customers.id))
          .where(
            and(
              eq(appointments.establishmentId, establishmentId),
              eq(appointments.employeeId, employeeId),
              eq(appointments.status, "completed"),
              gte(appointments.date, startDate),
              lte(appointments.date, endDate)
            )
          )
          .orderBy(asc(appointments.date), asc(appointments.startTime))

        // Arredonda só no fim, como os gráficos.
        const total = (key: "revenue" | "commission") =>
          Math.round(rows.reduce((sum, row) => sum + Number(row[key]), 0))

        return reply.send({
          ...employee,
          items: rows.map(({ revenue, commission, ...row }) => ({
            ...row,
            revenueInCents: Math.round(Number(revenue)),
            commissionInCents: Math.round(Number(commission)),
          })),
          totalRevenueInCents: total("revenue"),
          totalCommissionInCents: total("commission"),
        })
      }
    )
}
