import { and, asc, desc, eq, inArray } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  clubMemberships,
  clubPlans,
  customers,
  establishments,
} from "@/db/schema"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { reaisToCents } from "@/utils/price"
import { createMembership, loadPlanServices } from "./index"

const phone = z
  .string()
  .transform(value => value.replace(/\D/g, ""))
  .refine(value => value.length >= 10, "Celular inválido")

async function findEstablishment(slug: string) {
  const establishment = await db.query.establishments.findFirst({
    where: eq(establishments.slug, slug),
    columns: { id: true, clubEnabled: true },
  })
  if (!establishment) throw new BadRequestError("Loja não encontrada")
  return establishment
}

/** Clube de assinatura no link público (prefixo /public). */
export async function publicClubRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>()

  typedApp.get(
    "/:slug/club",
    {
      schema: {
        tags: ["Public"],
        summary:
          "Planos de assinatura da loja (vazio se o clube está desligado)",
        params: z.object({ slug: z.string() }),
        response: {
          200: z.array(
            z.object({
              id: z.string().uuid(),
              name: z.string(),
              description: z.string().nullable(),
              price: z.string(),
              monthlyLimit: z.number().nullable(),
              // Vazio = todos os serviços.
              services: z.array(z.string()),
            })
          ),
        },
      },
    },
    async (request, reply) => {
      const establishment = await findEstablishment(request.params.slug)
      if (!establishment.clubEnabled) return reply.send([])
      const plans = await db.query.clubPlans.findMany({
        where: and(
          eq(clubPlans.establishmentId, establishment.id),
          eq(clubPlans.active, true)
        ),
        orderBy: asc(clubPlans.price),
      })
      const planServices = await loadPlanServices(plans.map(p => p.id))
      return reply.send(
        plans.map(plan => ({
          id: plan.id,
          name: plan.name,
          description: plan.description,
          price: reaisToCents(plan.price),
          monthlyLimit: plan.monthlyLimit,
          services: (planServices.get(plan.id) ?? []).map(s => s.name),
        }))
      )
    }
  )

  typedApp.get(
    "/:slug/club/me",
    {
      schema: {
        tags: ["Public"],
        summary: "Assinatura do cliente (pelo celular)",
        params: z.object({ slug: z.string() }),
        querystring: z.object({ phone }),
        response: {
          200: z.object({
            membership: z
              .object({
                status: z.enum(["pending", "active", "canceled"]),
                paidUntil: z.string().nullable(),
                planName: z.string(),
              })
              .nullable(),
          }),
        },
      },
    },
    async (request, reply) => {
      const establishment = await findEstablishment(request.params.slug)
      const [membership] = await db
        .select({
          status: clubMemberships.status,
          paidUntil: clubMemberships.paidUntil,
          planName: clubPlans.name,
        })
        .from(clubMemberships)
        .innerJoin(customers, eq(clubMemberships.customerId, customers.id))
        .innerJoin(clubPlans, eq(clubMemberships.planId, clubPlans.id))
        .where(
          and(
            eq(clubMemberships.establishmentId, establishment.id),
            eq(customers.phoneNumber, request.query.phone),
            inArray(clubMemberships.status, ["pending", "active"])
          )
        )
        .orderBy(desc(clubMemberships.createdAt))
        .limit(1)
      return reply.send({ membership: membership ?? null })
    }
  )

  // Assinar pelo link: acha o cliente pelo celular (ou cadastra) e deixa a
  // assinatura aguardando o pagamento no salão.
  typedApp.post(
    "/:slug/club/subscribe",
    {
      schema: {
        tags: ["Public"],
        summary: "Assinar um plano do clube",
        params: z.object({ slug: z.string() }),
        body: z.object({
          planId: z.string().uuid(),
          name: z.string().trim().min(2),
          phone,
        }),
        response: { 201: z.object({ id: z.string().uuid() }) },
      },
    },
    async (request, reply) => {
      const establishment = await findEstablishment(request.params.slug)
      if (!establishment.clubEnabled) {
        throw new BadRequestError("Esta loja não está com assinaturas abertas")
      }
      const { planId, name, phone: phoneNumber } = request.body
      let customer = await db.query.customers.findFirst({
        where: and(
          eq(customers.establishmentId, establishment.id),
          eq(customers.phoneNumber, phoneNumber)
        ),
        columns: { id: true },
      })
      if (!customer) {
        ;[customer] = await db
          .insert(customers)
          .values({ establishmentId: establishment.id, name, phoneNumber })
          .returning({ id: customers.id })
      }
      const id = await createMembership({
        establishmentId: establishment.id,
        customerId: customer.id,
        planId,
      })
      return reply.status(201).send({ id })
    }
  )
}
