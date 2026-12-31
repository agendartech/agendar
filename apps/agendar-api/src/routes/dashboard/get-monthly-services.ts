import { and, eq, gte, lte, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { appointments } from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { currentMonth } from "@/utils/months"

export async function getMonthlyServices(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      "/establishments/monthly-services",
      {
        schema: {
          tags: ["Dashboard"],
          summary: "Obter número mensal de serviços ao longo de 12 meses",
          querystring: z.object({
            serviceId: z.string().uuid().optional(),
          }),
          response: {
            200: z.object({
              items: z.array(
                z.object({
                  month: z.string(),
                  value: z.number(),
                })
              ),
            }),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { serviceId } = request.query

        // Ano no fuso do salão: em UTC, 31/12 às 21h já seria o ano seguinte.
        const currentYear = Number(currentMonth().slice(0, 4))
        const startDateStr = `${currentYear}-01-01`
        const endDateStr = `${currentYear}-12-31`

        const conditions = [
          eq(appointments.establishmentId, establishmentId),
          eq(appointments.status, "completed"),
          gte(appointments.date, startDateStr),
          lte(appointments.date, endDateStr),
        ]

        if (serviceId) {
          conditions.push(eq(appointments.serviceId, serviceId))
        }

        const result = await db
          .select({
            year: sql<string>`EXTRACT(YEAR FROM ${appointments.date})`,
            month: sql<string>`EXTRACT(MONTH FROM ${appointments.date})`,
            count: sql<string>`COUNT(*)`,
          })
          .from(appointments)
          .where(and(...conditions))
          .groupBy(
            sql`EXTRACT(YEAR FROM ${appointments.date})`,
            sql`EXTRACT(MONTH FROM ${appointments.date})`
          )
          .orderBy(
            sql`EXTRACT(YEAR FROM ${appointments.date})`,
            sql`EXTRACT(MONTH FROM ${appointments.date})`
          )

        const dataMap = new Map<string, number>()
        for (const row of result) {
          const key = `${row.year}-${row.month.padStart(2, "0")}`
          dataMap.set(key, Number.parseInt(row.count, 10))
        }

        const monthNames = [
          "January",
          "February",
          "March",
          "April",
          "May",
          "June",
          "July",
          "August",
          "September",
          "October",
          "November",
          "December",
        ]

        const items = monthNames.map((month, index) => ({
          month,
          value:
            dataMap.get(
              `${currentYear}-${String(index + 1).padStart(2, "0")}`
            ) || 0,
        }))

        return reply.send({ items })
      }
    )
}
