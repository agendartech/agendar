import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { productSales, products } from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { BadRequestError } from "@/routes/_erros/bad-request-error"

const LOW_STOCK = 3

const toCents = (reais: string | null) =>
  Math.round(Number.parseFloat(reais ?? "0") * 100)

/**
 * Relatório de produtos do período: faturamento, custo e lucro das vendas
 * lançadas na comanda, ranking dos mais vendidos e produtos com estoque baixo.
 * Valores em centavos, como nos outros relatórios.
 */
export async function getProductSales(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      "/establishments/product-sales",
      {
        schema: {
          tags: ["Dashboard"],
          summary: "Vendas de produtos no período",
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
              revenue: z.number(),
              cost: z.number(),
              profit: z.number(),
              unitsSold: z.number(),
              topProducts: z.array(
                z.object({
                  name: z.string(),
                  quantity: z.number(),
                  revenue: z.number(),
                  profit: z.number(),
                })
              ),
              lowStock: z.array(
                z.object({
                  id: z.string().uuid(),
                  name: z.string(),
                  stock: z.number(),
                })
              ),
            }),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { startDate, endDate } = request.query

        if (endDate < startDate) {
          throw new BadRequestError(
            "endDate deve ser maior ou igual a startDate"
          )
        }

        const inPeriod = and(
          eq(productSales.establishmentId, establishmentId),
          // Só o que já foi pago: item ainda aberto na comanda não é receita.
          eq(productSales.paid, true),
          gte(productSales.saleDate, startDate),
          lte(productSales.saleDate, endDate)
        )
        const revenueSql = sql<string>`COALESCE(SUM(${productSales.quantity} * ${productSales.unitPrice}), 0)`
        const costSql = sql<string>`COALESCE(SUM(${productSales.quantity} * ${productSales.unitCost}), 0)`
        const unitsSql = sql<string>`COALESCE(SUM(${productSales.quantity}), 0)`

        const [totals] = await db
          .select({ revenue: revenueSql, cost: costSql, units: unitsSql })
          .from(productSales)
          .where(inPeriod)

        // Agrupa pelo nome gravado na venda: continua aparecendo mesmo se o
        // produto foi apagado depois.
        const ranking = await db
          .select({
            name: productSales.productName,
            quantity: unitsSql,
            revenue: revenueSql,
            cost: costSql,
          })
          .from(productSales)
          .where(inPeriod)
          .groupBy(productSales.productName)
          .orderBy(desc(unitsSql), desc(revenueSql))
          .limit(10)

        const lowStock = await db
          .select({
            id: products.id,
            name: products.name,
            stock: products.stock,
          })
          .from(products)
          .where(
            and(
              eq(products.establishmentId, establishmentId),
              eq(products.active, true),
              lte(products.stock, LOW_STOCK)
            )
          )
          .orderBy(asc(products.stock), asc(products.name))

        const revenue = toCents(totals?.revenue ?? "0")
        const cost = toCents(totals?.cost ?? "0")

        return reply.send({
          revenue,
          cost,
          profit: revenue - cost,
          unitsSold: Number(totals?.units ?? 0),
          topProducts: ranking.map(row => ({
            name: row.name,
            quantity: Number(row.quantity),
            revenue: toCents(row.revenue),
            profit: toCents(row.revenue) - toCents(row.cost),
          })),
          lowStock,
        })
      }
    )
}
