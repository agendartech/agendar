import { and, eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { customers, establishments } from "@/db/schema"
import { customerSchema } from "@/utils/schemas/customers"

export async function createCustomer(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.post(
      "/customers/:slug",
      {
        schema: {
          tags: ["Public"],
          summary: "Create customer",
          params: z.object({ slug: z.string() }),
          body: customerSchema.omit({ id: true }),
          response: {
            404: z.undefined(),
            200: z.object({
              id: z.string(),
            }),
            201: z.object({
              id: z.string(),
            }),
          },
        },
      },
      async (request, reply) => {
        const { slug } = request.params

        const establishment = await db.query.establishments.findFirst({
          where: () => eq(establishments.slug, slug),
        })

        if (!establishment) return reply.status(404).send()

        const data = request.body

        const existingCustomer = await db.query.customers.findFirst({
          where: () =>
            and(
              eq(customers.phoneNumber, data.phoneNumber),
              eq(customers.establishmentId, establishment.id)
            ),
        })

        if (existingCustomer) {
          // Rota sem login: só completa o que falta no cadastro. Trocar um
          // dado que já existe é com o salão, pelo painel.
          const missing = {
            birthDate: existingCustomer.birthDate ?? data.birthDate ?? null,
            email: existingCustomer.email || data.email || null,
            cpf: existingCustomer.cpf || data.cpf || null,
            address: existingCustomer.address || data.address || null,
            city: existingCustomer.city || data.city || null,
            state: existingCustomer.state || data.state || null,
            notes: existingCustomer.notes || data.notes || null,
          }
          const [updatedCustomer] = await db
            .update(customers)
            .set(missing)
            .where(eq(customers.id, existingCustomer.id))
            .returning({ id: customers.id })

          return reply.status(200).send(updatedCustomer)
        }

        const [createdCustomer] = await db
          .insert(customers)
          .values({
            ...data,
            establishmentId: establishment.id,
          })
          .returning({ id: customers.id })

        return reply.status(201).send(createdCustomer)
      }
    )
  })
}
