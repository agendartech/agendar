import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { auth } from "@/middlewares/auth"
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
          summary:
            "Obter receita líquida (serviços - comissões + lucro dos produtos)",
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

        const totals = await getRevenueTotals(
          establishmentId,
          startDate,
          endDate
        )

        return reply.send({ value: totals.netRevenue })
      }
    )
}
