import bcrypt from "bcrypt"
import { and, eq, ne } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { admins } from "@/db/schema"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import {
  EMAIL_IN_USE,
  MANAGER_NOT_FOUND,
  managerById,
  managerInput,
  managerParams,
} from "./schema"

export async function updateManager(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().patch(
    "/managers/:id",
    {
      schema: {
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        summary: "Update admin panel manager",
        params: managerParams,
        body: managerInput.extend({ active: z.boolean() }).partial(),
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      const { id } = request.params
      const { name, email, password, active } = request.body

      if (email) {
        const taken = await db.query.admins.findFirst({
          columns: { id: true },
          where: and(eq(admins.email, email), ne(admins.id, id)),
        })
        if (taken) throw new BadRequestError(EMAIL_IN_USE)
      }

      const [updated] = await db
        .update(admins)
        .set({
          name,
          email,
          active,
          password: password ? await bcrypt.hash(password, 10) : undefined,
          updatedAt: new Date(),
        })
        .where(managerById(id))
        .returning({ id: admins.id })

      if (!updated) throw new BadRequestError(MANAGER_NOT_FOUND)

      return reply.status(204).send(null)
    }
  )
}
