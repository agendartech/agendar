import { eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { establishments } from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { assertNoAutoRenewals } from "@/utils/online-payments"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"
import { isUniqueViolation } from "@/utils/unique-violation"

export async function updateEstablishment(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.put(
      "/establishments",
      {
        schema: {
          tags: ["Establishment"],
          summary: "Atualizar dados do estabelecimento",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          body: z.object({
            name: z.string().optional(),
            phone: z.string().optional(),
            googleMapsLink: z.string().optional(),
            address: z.string().optional(),
            servicesPerformed: z.string().optional(),
            slug: z.string().optional(),
            activeCustomers: z.string().optional(),
            experienceTime: z.string().optional(),
            logoUrl: z.string().optional(),
            bannerUrl: z.string().optional(),
            about: z.string().optional(),
            theme: z
              .enum(["blue", "green", "purple", "orange", "red"])
              .optional(),
            active: z.boolean().optional(),
            customerSignupMode: z.enum(["simple", "full"]).optional(),
            packagesEnabled: z.boolean().optional(),
            productsEnabled: z.boolean().optional(),
            clubEnabled: z.boolean().optional(),
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const data = request.body
        if (data.clubEnabled === false) {
          await assertNoAutoRenewals(establishmentId)
        }

        try {
          await db
            .update(establishments)
            .set({ ...data })
            .where(eq(establishments.id, establishmentId))
        } catch (error) {
          if (isUniqueViolation(error)) {
            throw new BadRequestError(
              "Já existe um estabelecimento com este slug. Por favor, escolha outro."
            )
          }
          throw error
        }

        return reply.status(204).send(null)
      }
    )
  })
}
