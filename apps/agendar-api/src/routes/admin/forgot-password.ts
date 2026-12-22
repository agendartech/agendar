import { eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { sendEmail } from "@/clients/resend"
import { db } from "@/db"
import { admins, verifications } from "@/db/schema"
import { adminVerificationIdentifier } from "@/utils/admin-verification"
import { resetPasswordTemplate } from "@/utils/reset-password-template"

export async function adminForgotPassword(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    "/admin/forgot-password",
    {
      schema: {
        tags: ["Admin"],
        summary: "Administrator forgot password",
        body: z.object({
          email: z.string().email(),
        }),
        response: {
          201: z.object({
            message: z.string(),
          }),
        },
      },
    },
    async (request, reply) => {
      const email = request.body.email.toLowerCase()
      const message =
        "Se o e-mail existir, você receberá as instruções em breve."

      const admin = await db.query.admins.findFirst({
        where: eq(admins.email, email),
      })

      if (!admin) {
        return reply.status(201).send({ message })
      }

      const identifier = adminVerificationIdentifier(email)
      const token = crypto.randomUUID()

      await db
        .delete(verifications)
        .where(eq(verifications.identifier, identifier))
      await db.insert(verifications).values({
        identifier,
        value: token,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      })

      const { error } = await sendEmail(
        [email],
        "Redefinição de senha do administrador — Agendar",
        resetPasswordTemplate(token, "administrador", "/admin/reset-password")
      )
      if (error) {
        request.log.error(error, "Falha ao enviar redefinição de senha")
      }

      return reply.status(201).send({ message })
    }
  )
}
