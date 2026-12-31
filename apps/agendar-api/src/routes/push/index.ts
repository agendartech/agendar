import { and, eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  appointments,
  customers,
  establishments,
  services,
  webPushSubscriptions,
} from "@/db/schema"
import { env } from "@/env"
import { auth } from "@/middlewares/auth"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { formatAppointmentDateTime } from "@/utils/appointment-conflicts"
import { getVapidKeys, isPushServiceUrl, sendWebPush } from "@/utils/web-push"

const subscriptionSchema = z.object({
  endpoint: z
    .string()
    .url()
    .refine(isPushServiceUrl, "Serviço de notificação desconhecido"),
  keys: z.object({ p256dh: z.string().min(10), auth: z.string().min(10) }),
})

async function saveSubscription(
  subscription: z.infer<typeof subscriptionSchema>,
  owner: { type: "partner" | "employee" | "customer"; id: string }
) {
  const values = {
    endpoint: subscription.endpoint,
    p256dh: subscription.keys.p256dh,
    auth: subscription.keys.auth,
    ownerType: owner.type,
    ownerId: owner.id,
  }
  await db
    .insert(webPushSubscriptions)
    .values(values)
    .onConflictDoUpdate({ target: webPushSubscriptions.endpoint, set: values })
}

/**
 * Notificações do navegador (Web Push). O painel (dono e profissional) e o
 * link do cliente se inscrevem aqui; os avisos saem em
 * `utils/notify-new-appointment.ts`.
 */
export async function pushRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>()

  typedApp.get(
    "/push/public-key",
    {
      schema: {
        tags: ["Push"],
        summary: "Chave pública VAPID para inscrever o navegador",
        response: { 200: z.object({ publicKey: z.string() }) },
      },
    },
    async (_request, reply) => {
      const { publicKey } = await getVapidKeys()
      return reply.send({ publicKey })
    }
  )

  // Cliente do link público, identificado pelo celular.
  typedApp.post(
    "/public/:slug/push/subscribe",
    {
      schema: {
        tags: ["Push"],
        summary: "Cliente ativa os avisos de agendamento no celular",
        params: z.object({ slug: z.string() }),
        body: z.object({
          phone: z.string().transform(value => value.replace(/\D/g, "")),
          subscription: subscriptionSchema,
          // Agendamento recém-feito: já manda a confirmação dele.
          appointmentId: z.string().uuid().optional(),
        }),
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      const establishment = await db.query.establishments.findFirst({
        where: eq(establishments.slug, request.params.slug),
        columns: { id: true, name: true, slug: true },
      })
      if (!establishment) throw new BadRequestError("Loja não encontrada")
      const customer = await db.query.customers.findFirst({
        where: and(
          eq(customers.establishmentId, establishment.id),
          eq(customers.phoneNumber, request.body.phone)
        ),
        columns: { id: true, name: true },
      })
      if (!customer) throw new BadRequestError("Cliente não encontrado")

      await saveSubscription(request.body.subscription, {
        type: "customer",
        id: customer.id,
      })
      reply.status(204).send(null)

      const url = `${env.FRONTEND_URL}/${establishment.slug}`
      const { appointmentId } = request.body
      const [appointment] = appointmentId
        ? await db
            .select({
              date: appointments.date,
              startTime: appointments.startTime,
              serviceName: services.name,
            })
            .from(appointments)
            .innerJoin(services, eq(services.id, appointments.serviceId))
            .where(
              and(
                eq(appointments.id, appointmentId),
                eq(appointments.customerId, customer.id)
              )
            )
        : []

      sendWebPush(
        [{ type: "customer", id: customer.id }],
        appointment
          ? {
              title: "Agendamento confirmado ✅",
              body: `${appointment.serviceName} em ${establishment.name}, ${
                formatAppointmentDateTime(
                  new Date(`${appointment.date}T00:00:00Z`),
                  appointment.startTime.toISOString().slice(11, 16)
                ).full
              }.`,
              url,
              tag: `agendamento-${appointmentId}`,
            }
          : {
              title: "Avisos ativados",
              body: `Você vai receber aqui os avisos dos seus agendamentos em ${establishment.name}.`,
              url,
            },
        request.log
      )
    }
  )

  // Dono ou profissional logado no painel.
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)

    typedApp.post(
      "/push/subscribe",
      {
        schema: {
          tags: ["Push"],
          summary: "Dono ou profissional ativa os avisos no celular",
          security: [{ bearerAuth: [] }],
          body: z.object({ subscription: subscriptionSchema }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const partnerId = await request.getCurrentPartnerId()
        const token = await request.jwtVerify<{ sub: string; role?: string }>()
        const owner =
          token.role === "employee"
            ? { type: "employee" as const, id: token.sub }
            : { type: "partner" as const, id: partnerId }
        await saveSubscription(request.body.subscription, owner)
        return reply.status(204).send(null)
      }
    )
  })
}
