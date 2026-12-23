import { eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { admins, verifications } from "@/db/schema"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { adminVerificationIdentifier } from "@/utils/admin-verification"
import { MANAGER_NOT_FOUND, managerById, managerParams } from "./schema"

export async function deleteManager(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().delete(
    "/managers/:id",
    {
      schema: {
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        summary: "Delete admin panel manager",
        params: managerParams,
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      const [deleted] = await db
        .delete(admins)
        .where(managerById(request.params.id))
        .returning({ email: admins.email })

      if (!deleted) throw new BadRequestError(MANAGER_NOT_FOUND)

      await db
        .delete(verifications)
        .where(
          eq(
            verifications.identifier,
            adminVerificationIdentifier(deleted.email)
          )
        )

      return reply.status(204).send(null)
    }
  )
}
