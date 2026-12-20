import { and, eq, gte, lte, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { appointments, clubPayments, productSales } from "@/db/schema"
import { auth } from "@/middlewares/auth"

export async function getDailyRevenue(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      "/establishments/daily-revenue",
      {
        schema: {
          tags: ["Dashboard"],
          summary: "Obter receita diária por período",
          querystring: z.object({
            startDate: z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato deve ser YYYY-MM-DD"),
            endDate: z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato deve ser YYYY-MM-DD"),
          }),
          response: {
            200: z.object({
              items: z.array(
                z.object({
                  date: z.string(),
                  // Total do dia (serviços + produtos), em centavos.
                  value: z.number(),
                  services: z.number(),
                  products: z.number(),
                  subscriptions: z.number(),
                })
              ),
            }),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { startDate, endDate } = request.query

        if (new Date(endDate) < new Date(startDate)) {
          throw new Error("endDate deve ser maior ou igual a startDate")
        }

        const revenueData = await db
          .select({
            date: appointments.date,
            total: sql<string>`COALESCE(SUM(${appointments.paymentAmount}), 0)`,
          })
          .from(appointments)
          .where(
            and(
              eq(appointments.establishmentId, establishmentId),
              gte(appointments.date, startDate),
              lte(appointments.date, endDate),
              eq(appointments.status, "completed")
            )
          )
          .groupBy(appointments.date)

        // Vendas de produtos já pagas, pelo dia da venda.
        const productData = await db
          .select({
            date: productSales.saleDate,
            total: sql<string>`COALESCE(SUM(${productSales.quantity} * ${productSales.unitPrice}), 0)`,
          })
          .from(productSales)
          .where(
            and(
              eq(productSales.establishmentId, establishmentId),
              eq(productSales.paid, true),
              gte(productSales.saleDate, startDate),
              lte(productSales.saleDate, endDate)
            )
          )
          .groupBy(productSales.saleDate)

        // Mensalidades do clube de assinatura, pelo dia do pagamento.
        const clubData = await db
          .select({
            date: clubPayments.paidAt,
            total: sql<string>`COALESCE(SUM(${clubPayments.amount}), 0)`,
          })
          .from(clubPayments)
          .where(
            and(
              eq(clubPayments.establishmentId, establishmentId),
              gte(clubPayments.paidAt, startDate),
              lte(clubPayments.paidAt, endDate)
            )
          )
          .groupBy(clubPayments.paidAt)

        const toCents = (reais: string) =>
          Math.round(Number.parseFloat(reais) * 100)
        const revenueMap = new Map<string, number>()
        for (const row of revenueData) {
          revenueMap.set(row.date, toCents(row.total))
        }
        const clubMap = new Map<string, number>()
        for (const row of clubData) {
          clubMap.set(row.date, toCents(row.total))
        }
        const productMap = new Map<string, number>()
        for (const row of productData) {
          productMap.set(row.date, toCents(row.total))
        }

        const items: Array<{
          date: string
          value: number
          services: number
          products: number
          subscriptions: number
        }> = []
        const currentDate = new Date(startDate)
        const endDateTime = new Date(endDate)

        while (currentDate <= endDateTime) {
          const dateStr = currentDate.toISOString().split("T")[0]
          const services = revenueMap.get(dateStr) || 0
          const products = productMap.get(dateStr) || 0
          const subscriptions = clubMap.get(dateStr) || 0
          items.push({
            date: dateStr,
            value: services + products + subscriptions,
            services,
            products,
            subscriptions,
          })
          currentDate.setDate(currentDate.getDate() + 1)
        }

        return reply.send({ items })
      }
    )
}
