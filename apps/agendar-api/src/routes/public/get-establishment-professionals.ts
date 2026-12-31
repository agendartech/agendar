import { and, asc, eq, isNull } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { employees, establishments } from "@/db/schema"

export async function getEstablishmentProfessionals(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/:slug/professionals",
    {
      schema: {
        tags: ["Public"],
        summary: "Listar profissionais da loja",
        params: z.object({ slug: z.string() }),
        response: {
          404: z.undefined(),
          200: z.array(
            z.object({
              id: z.string(),
              name: z.string(),
              avatarUrl: z.string().nullable(),
              biography: z.string().nullable(),
            })
          ),
        },
      },
    },
    async (req, reply) => {
      const { slug } = req.params

      const est = await db.query.establishments.findFirst({
        where: eq(establishments.slug, slug),
        columns: { id: true },
      })

      if (!est) return reply.status(404).send()

      const result = await db.query.employees.findMany({
        where: and(
          eq(employees.establishmentId, est.id),
          isNull(employees.deletedAt)
        ),
        columns: {
          id: true,
          name: true,
          avatarUrl: true,
          biography: true,
        },
        orderBy: asc(employees.name),
      })

      return reply.send(result)
    }
  )
}
