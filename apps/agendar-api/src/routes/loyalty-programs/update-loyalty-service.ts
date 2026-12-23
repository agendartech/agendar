import { and, eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { loyaltyPointRules, loyaltyPrograms } from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { requireActiveSubscription } from "@/middlewares/require-active-subscription"
import { BadRequestError } from "@/routes/_erros/bad-request-error"

export async function updateLoyaltyService(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.register(requireActiveSubscription)
    typedApp.put(
      "/loyalty-programs/:programId/services/:serviceId",
      {
        schema: {
          tags: ["Loyalty"],
          summary: "Update points for a service in a loyalty program",
          security: [{ bearerAuth: [] }],
          params: z.object({
            programId: z.string().uuid(),
            serviceId: z.string().uuid(),
          }),
          body: z.object({
            points: z.number().min(0),
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const { programId, serviceId } = request.params
        const { points } = request.body
        const { establishmentId } = await request.getCurrentEstablishmentId()

        const program = await db.query.loyaltyPrograms.findFirst({
          where: and(
            eq(loyaltyPrograms.id, programId),
            eq(loyaltyPrograms.establishmentId, establishmentId)
          ),
          columns: { id: true },
        })

        if (!program) {
          throw new BadRequestError("Programa de fidelidade não encontrado")
        }

        await db
          .update(loyaltyPointRules)
          .set({ points })
          .where(
            and(
              eq(loyaltyPointRules.loyaltyProgramId, programId),
              eq(loyaltyPointRules.serviceId, serviceId)
            )
          )

        return reply.status(204).send(null)
      }
    )
  })
}
