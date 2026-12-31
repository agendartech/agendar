import { and, eq, isNull } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { services } from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { reaisToCents } from "@/utils/price"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"
import { serviceSchema } from "@/utils/schemas/services"

export async function getService(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.get(
      "/services/:id",
      {
        schema: {
          tags: ["Service"],
          summary: "Get establishment service by id",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({
            id: z.string().uuid(),
          }),
          response: {
            200: serviceSchema,
            404: z.object({ message: z.string() }),
          },
        },
      },
      async (request, reply) => {
        const { id } = request.params
        const { establishmentId } = await request.getCurrentEstablishmentId()

        const service = await db.query.services.findFirst({
          where: and(
            eq(services.establishmentId, establishmentId),
            eq(services.id, id),
            isNull(services.deletedAt)
          ),
          columns: {
            id: true,
            name: true,
            active: true,
            description: true,
            durationInMinutes: true,
            image: true,
            price: true,
          },
          with: {
            categories: {
              with: {
                category: {
                  columns: {
                    id: true,
                    name: true,
                  },
                },
              },
            },
          },
        })

        if (!service) {
          return reply.status(404).send({ message: "Service not found" })
        }

        const result = {
          ...service,
          price: reaisToCents(service.price),
          categories: service.categories.map(sc => sc.category),
        }

        return reply.status(200).send(result)
      }
    )
  })
}
