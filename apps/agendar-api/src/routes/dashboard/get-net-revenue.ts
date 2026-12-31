import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { auth } from "@/middlewares/auth"
import { getExpensesReport } from "@/routes/expenses/get-report"
import { getRevenueTotals } from "@/utils/revenue-totals"

export async function getNetRevenue(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      "/establishments/net-revenue",
      {
        schema: {
          tags: ["Dashboard"],
          summary: "Obter receita líquida (receita total - custos do período)",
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
              value: z.number(),
              includesExpenses: z.boolean(),
            }),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId, actorEmployeeId } =
          await request.getCurrentEstablishmentId()
        const { startDate, endDate } = request.query

        if (new Date(endDate) < new Date(startDate)) {
          throw new Error("endDate deve ser maior ou igual a startDate")
        }

        // Despesas e folha só o dono vê: com elas no valor, o profissional que
        // acessa os relatórios descobriria os salários pela diferença.
        if (actorEmployeeId) {
          const { netRevenue } = await getRevenueTotals(
            establishmentId,
            startDate,
            endDate
          )
          return reply.send({ value: netRevenue, includesExpenses: false })
        }

        const { profit } = await getExpensesReport(
          establishmentId,
          startDate,
          endDate
        )
        return reply.send({ value: profit, includesExpenses: true })
      }
    )
}
