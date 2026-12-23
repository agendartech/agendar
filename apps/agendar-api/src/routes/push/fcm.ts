import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { fcmTokens } from "@/db/schema"
import { UnauthorizedError } from "@/routes/_erros/unauthorized-error"

/**
 * Celular que recebe os avisos do app. O dono do aviso é quem está logado: o
 * `userId` que o app manda no corpo é ignorado, senão qualquer um trocaria o
 * celular de outra pessoa.
 */
export async function fcmRoutes(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().put(
    "/fcm/register",
    {
      schema: {
        tags: ["Push"],
        summary: "Registrar o celular que recebe os avisos do app",
        security: [{ bearerAuth: [] }],
        body: z.object({
          token: z.string().min(1),
          userId: z.string().optional(),
        }),
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      const { sub, role } = await request
        .jwtVerify<{ sub: string; role?: string }>()
        .catch(() => {
          throw new UnauthorizedError("Token inválido")
        })
      // Token do cadastro de dono não tem papel.
      if (role && role !== "partner" && role !== "employee") {
        throw new UnauthorizedError("Token inválido")
      }

      const { token } = request.body
      await db
        .insert(fcmTokens)
        .values({ userId: sub, token })
        .onConflictDoUpdate({ target: fcmTokens.userId, set: { token } })
      return reply.status(204).send(null)
    }
  )
}
