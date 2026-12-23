import bcrypt from "bcrypt"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { admins } from "@/db/schema"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { EMAIL_IN_USE, managerInput } from "./schema"

export async function createManager(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    "/managers",
    {
      schema: {
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        summary: "Create admin panel manager",
        body: managerInput,
        response: { 201: z.object({ id: z.string().uuid() }) },
      },
    },
    async (request, reply) => {
      const { name, email, password } = request.body

      const [created] = await db
        .insert(admins)
        .values({
          name,
          email,
          password: await bcrypt.hash(password, 10),
          role: "admin",
        })
        .onConflictDoNothing({ target: admins.email })
        .returning({ id: admins.id })

      if (!created) throw new BadRequestError(EMAIL_IN_USE)

      return reply.status(201).send(created)
    }
  )
}
