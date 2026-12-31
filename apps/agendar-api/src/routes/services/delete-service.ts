import { and, eq, isNull } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { services } from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { archiveService } from "@/utils/archive"
import { sendCancellationMessages } from "@/utils/customer-messages"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"
import { BadRequestError } from "../_erros/bad-request-error"

export async function deleteService(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.delete(
      "/services/:id",
      {
        schema: {
          tags: ["Service"],
          summary: "Delete service",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({
            id: z.string().uuid(),
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()

        const { id: serviceId } = request.params

        const serviceExists = await db.query.services.findFirst({
          where: and(
            eq(services.establishmentId, establishmentId),
            eq(services.id, serviceId),
            isNull(services.deletedAt)
          ),
          columns: {
            id: true,
          },
        })

        if (!serviceExists) {
          throw new BadRequestError("Service not found")
        }

        const canceled = await db.transaction(tx =>
          archiveService(tx, serviceId)
        )

        reply.status(204).send(null)

        sendCancellationMessages(canceled, request.log)
      }
    )
  })
}
