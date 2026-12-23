import { and, eq, inArray } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  customerLoyaltyPoints,
  customers,
  establishments,
  loyaltyPointRules,
  loyaltyPrograms,
  services,
} from "@/db/schema"

export async function getPublicLoyaltyPrograms(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/:slug/loyalty-programs",
    {
      schema: {
        tags: ["Public"],
        summary: "Listar programas de fidelidade públicos da loja",
        description:
          "Com `phone`, devolve também os pontos do cliente em cada programa (null se o celular não é cliente da loja).",
        params: z.object({ slug: z.string() }),
        querystring: z.object({
          phone: z
            .string()
            .transform(value => value.replace(/\D/g, ""))
            .optional(),
        }),
        response: {
          404: z.undefined(),
          200: z.array(
            z.object({
              id: z.string().uuid(),
              name: z.string(),
              serviceRewardId: z.string().uuid(),
              serviceRewardName: z.string(),
              requiredPoints: z.number(),
              rules: z.array(
                z.object({
                  serviceId: z.string().uuid(),
                  serviceName: z.string(),
                  points: z.number(),
                })
              ),
              customerPoints: z.number().nullable(),
            })
          ),
        },
      },
    },
    async (req, reply) => {
      const { slug } = req.params

      const est = await db.query.establishments.findFirst({
        where: eq(establishments.slug, slug),
        columns: { id: true },
      })

      if (!est) return reply.status(404).send()

      const programs = await db.query.loyaltyPrograms.findMany({
        where: eq(loyaltyPrograms.establishmentId, est.id),
        columns: {
          id: true,
          name: true,
          serviceRewardId: true,
          requiredPoints: true,
          active: true,
        },
      })

      if (!programs.length) return reply.send([])

      // pegar serviços de recompensa
      const rewardServiceIds = programs.map(p => p.serviceRewardId)
      const rewardServices = await db.query.services.findMany({
        where: inArray(services.id, rewardServiceIds),
        columns: { id: true, name: true },
      })
      const rewardServiceNameById = Object.fromEntries(
        rewardServices.map(s => [s.id, s.name])
      )

      const rules = await db.query.loyaltyPointRules.findMany({
        where: inArray(
          loyaltyPointRules.loyaltyProgramId,
          programs.map(p => p.id)
        ),
        columns: {
          loyaltyProgramId: true,
          serviceId: true,
          points: true,
        },
      })

      const ruleServiceIds = rules.map(r => r.serviceId)
      const ruleServices = await db.query.services.findMany({
        where: inArray(services.id, ruleServiceIds),
        columns: { id: true, name: true },
      })
      const ruleServiceNameById = Object.fromEntries(
        ruleServices.map(s => [s.id, s.name])
      )

      // Pontos do cliente identificado pelo celular (link público).
      const pointsByProgram = new Map<string, number>()
      let isCustomer = false
      const phone = req.query.phone
      if (phone && phone.length >= 10) {
        const customer = await db.query.customers.findFirst({
          where: and(
            eq(customers.establishmentId, est.id),
            eq(customers.phoneNumber, phone)
          ),
          columns: { id: true },
        })
        if (customer) {
          isCustomer = true
          const balances = await db
            .select({
              programId: customerLoyaltyPoints.loyaltyProgramId,
              points: customerLoyaltyPoints.points,
            })
            .from(customerLoyaltyPoints)
            .where(eq(customerLoyaltyPoints.customerId, customer.id))
          for (const balance of balances) {
            pointsByProgram.set(balance.programId, balance.points)
          }
        }
      }

      const result = programs
        .filter(p => p.active)
        .map(program => ({
          id: program.id,
          name: program.name,
          serviceRewardId: program.serviceRewardId,
          customerPoints: isCustomer
            ? (pointsByProgram.get(program.id) ?? 0)
            : null,
          serviceRewardName:
            rewardServiceNameById[program.serviceRewardId] ??
            "Serviço não encontrado",
          requiredPoints: program.requiredPoints,
          rules: rules
            .filter(r => r.loyaltyProgramId === program.id)
            .map(r => ({
              serviceId: r.serviceId,
              serviceName:
                ruleServiceNameById[r.serviceId] ?? "Serviço não encontrado",
              points: r.points,
            })),
        }))
        .sort((a, b) => a.name.localeCompare(b.name))

      return reply.send(result)
    }
  )
}
