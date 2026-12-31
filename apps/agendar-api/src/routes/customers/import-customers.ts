import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { customers } from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"

const MAX_CONTACTS = 5000
const CHUNK = 500

/**
 * Celular no formato salvo (só dígitos, DDD + número). Tira o +55 e
 * descarta o que não for número brasileiro de 10 ou 11 dígitos.
 */
export function normalizeBrazilianPhone(raw: string) {
  let digits = raw.replace(/\D/g, "")
  // Número de outro país (+1, +351...) não é cliente daqui.
  if (/^\s*\+/.test(raw) && !digits.startsWith("55")) return null
  if (digits.startsWith("00")) digits = digits.slice(2)
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55"))
    digits = digits.slice(2)
  if (digits.startsWith("0")) digits = digits.slice(1)
  return digits.length === 10 || digits.length === 11 ? digits : null
}

/**
 * Importa contatos do celular como clientes, todos de uma vez. Quem já é
 * cliente (mesmo celular na loja) é pulado; números inválidos também.
 */
export async function importCustomers(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.post(
      "/customers/import",
      {
        schema: {
          tags: ["Customer"],
          summary: "Import customers from phone contacts",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          body: z.object({
            contacts: z
              .array(
                z.object({
                  name: z.string().trim().max(200),
                  phoneNumber: z.string().max(40),
                })
              )
              .min(1)
              .max(MAX_CONTACTS),
          }),
          response: {
            200: z.object({
              created: z.number(),
              skipped: z.number(),
              invalid: z.number(),
            }),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()

        const byPhone = new Map<string, string>()
        let invalid = 0
        for (const contact of request.body.contacts) {
          const phone = normalizeBrazilianPhone(contact.phoneNumber)
          if (!phone) {
            invalid++
            continue
          }
          if (!byPhone.has(phone))
            byPhone.set(phone, contact.name || "Sem nome")
        }

        const rows = [...byPhone].map(([phoneNumber, name]) => ({
          establishmentId,
          name,
          phoneNumber,
        }))

        let created = 0
        for (let i = 0; i < rows.length; i += CHUNK) {
          const inserted = await db
            .insert(customers)
            .values(rows.slice(i, i + CHUNK))
            .onConflictDoNothing({
              target: [customers.establishmentId, customers.phoneNumber],
            })
            .returning({ id: customers.id })
          created += inserted.length
        }

        return reply.send({
          created,
          skipped: request.body.contacts.length - invalid - created,
          invalid,
        })
      }
    )
  })
}
