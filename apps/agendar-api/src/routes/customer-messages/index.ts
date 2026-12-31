import { and, eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { getWhatsAppStatus } from "@/clients/zapi"
import { db } from "@/db"
import {
  customerMessageKinds,
  customerMessages,
  customers,
  establishments,
} from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import {
  DEFAULT_MESSAGES,
  getShopMessage,
  isOptOutSignature,
  messageFooter,
  unknownFields,
} from "@/utils/customer-messages"
import { whatsappOptOutSchema } from "@/utils/schemas/customers"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"

const MAX_LENGTH = 1000

const optOutLinkSchema = z.object({
  c: z.string().uuid(),
  k: z.string().min(1),
})

/**
 * Mensagens de WhatsApp ao cliente. A edição é só do dono: as rotas não estão
 * em nenhuma área liberada ao profissional.
 */
export async function customerMessagesRoutes(app: FastifyInstance) {
  const publicApp = app.withTypeProvider<ZodTypeProvider>()

  async function customerFromLink(
    slug: string,
    link: { c: string; k: string }
  ) {
    if (!isOptOutSignature(link.c, link.k)) {
      throw new BadRequestError("Link inválido")
    }
    const [row] = await db
      .select({
        id: customers.id,
        shopName: establishments.name,
        optOut: customers.whatsappOptOut,
      })
      .from(customers)
      .innerJoin(
        establishments,
        eq(customers.establishmentId, establishments.id)
      )
      .where(and(eq(customers.id, link.c), eq(establishments.slug, slug)))
    if (!row) throw new BadRequestError("Link inválido")
    return row
  }

  publicApp.get(
    "/public/:slug/whatsapp-preferences",
    {
      schema: {
        tags: ["Public"],
        summary: "O que o cliente recebe no WhatsApp (link da mensagem)",
        params: z.object({ slug: z.string() }),
        querystring: optOutLinkSchema,
        response: {
          200: z.object({
            shopName: z.string(),
            optOut: whatsappOptOutSchema,
          }),
        },
      },
    },
    async request => {
      const { shopName, optOut } = await customerFromLink(
        request.params.slug,
        request.query
      )
      return { shopName, optOut }
    }
  )

  publicApp.put(
    "/public/:slug/whatsapp-preferences",
    {
      schema: {
        tags: ["Public"],
        summary: "Cliente escolhe o que recebe no WhatsApp",
        params: z.object({ slug: z.string() }),
        body: optOutLinkSchema.extend({ optOut: whatsappOptOutSchema }),
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      const { optOut, ...link } = request.body
      const { id } = await customerFromLink(request.params.slug, link)
      await db
        .update(customers)
        .set({ whatsappOptOut: optOut })
        .where(eq(customers.id, id))
      return reply.status(204).send(null)
    }
  )

  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)

    typedApp.get(
      "/customer-messages",
      {
        schema: {
          tags: ["Customer messages"],
          summary: "Mensagens de WhatsApp ao cliente",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          response: {
            200: z.object({
              status: z.enum(["on", "off", "disconnected"]),
              messages: z.array(
                z.object({
                  kind: z.enum(customerMessageKinds),
                  enabled: z.boolean(),
                  body: z.string(),
                  defaultBody: z.string(),
                  fields: z.array(z.string()),
                  footer: z.string(),
                })
              ),
            }),
          },
        },
      },
      async request => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const [status, shop] = await Promise.all([
          getWhatsAppStatus(),
          db.query.establishments.findFirst({
            where: eq(establishments.id, establishmentId),
          }),
        ])
        if (!shop) throw new BadRequestError("Loja não encontrada")
        const messages = await Promise.all(
          customerMessageKinds.map(async kind => ({
            kind,
            ...(await getShopMessage(establishmentId, kind)),
            defaultBody: DEFAULT_MESSAGES[kind].body,
            fields: DEFAULT_MESSAGES[kind].fields,
            footer: messageFooter(kind, shop),
          }))
        )
        return { status, messages }
      }
    )

    typedApp.put(
      "/customer-messages/:kind",
      {
        schema: {
          tags: ["Customer messages"],
          summary: "Ligar, desligar ou editar uma mensagem",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({ kind: z.enum(customerMessageKinds) }),
          body: z.object({
            enabled: z.boolean(),
            body: z
              .string()
              .trim()
              .min(1, "Escreva a mensagem")
              .max(MAX_LENGTH, `Use no máximo ${MAX_LENGTH} caracteres`),
          }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { kind } = request.params
        const { enabled, body } = request.body

        const [unknown] = unknownFields(kind, body)
        if (unknown !== undefined) {
          throw new BadRequestError(
            `O campo {${unknown}} não existe nesta mensagem. Use os botões para inserir os campos.`
          )
        }

        const values = {
          enabled,
          body: body === DEFAULT_MESSAGES[kind].body ? null : body,
        }
        await db
          .insert(customerMessages)
          .values({ establishmentId, kind, ...values })
          .onConflictDoUpdate({
            target: [customerMessages.establishmentId, customerMessages.kind],
            set: { ...values, updatedAt: new Date() },
          })
        return reply.status(204).send(null)
      }
    )
  })
}
