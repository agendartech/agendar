import { asc, eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { admins } from "@/db/schema"

export async function listManagers(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/managers",
    {
      schema: {
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        summary: "List admin panel managers",
        response: {
          200: z.object({
            managers: z.array(
              z.object({
                id: z.string().uuid(),
                name: z.string().nullable(),
                email: z.string(),
                active: z.boolean(),
                createdAt: z.date(),
              })
            ),
          }),
        },
      },
    },
    async () => {
      const managers = await db
        .select({
          id: admins.id,
          name: admins.name,
          email: admins.email,
          active: admins.active,
          createdAt: admins.createdAt,
        })
        .from(admins)
        .where(eq(admins.role, "admin"))
        .orderBy(asc(admins.createdAt))

      return { managers }
    }
  )
}
