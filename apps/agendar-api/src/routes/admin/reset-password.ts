import bcrypt from "bcrypt"
import { and, eq, gt } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { admins, verifications } from "@/db/schema"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { emailFromAdminVerification } from "@/utils/admin-verification"

export async function adminResetPassword(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    "/admin/reset-password",
    {
      schema: {
        tags: ["Admin"],
        summary: "Administrator reset password",
        body: z.object({
          token: z.string(),
          password: z.string().min(8).max(100),
        }),
        response: {
          200: z.object({}),
        },
      },
    },
    async (request, reply) => {
      const { token, password } = request.body

      const verification = await db.query.verifications.findFirst({
        where: and(
          eq(verifications.value, token),
          gt(verifications.expiresAt, new Date())
        ),
      })
      // Tokens de donos de loja não valem aqui.
      const email =
        verification && emailFromAdminVerification(verification.identifier)

      if (!verification || !email) {
        throw new BadRequestError("Link inválido ou expirado.")
      }

      const hashedPassword = await bcrypt.hash(password, 10)

      const [updated] = await db
        .update(admins)
        .set({ password: hashedPassword })
        .where(eq(admins.email, email))
        .returning({ id: admins.id })

      if (!updated) {
        throw new BadRequestError("Link inválido ou expirado.")
      }

      await db
        .delete(verifications)
        .where(eq(verifications.id, verification.id))

      return reply.status(200).send({})
    }
  )
}
