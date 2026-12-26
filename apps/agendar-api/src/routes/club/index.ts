import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  clubMemberships,
  clubPayments,
  clubPlanServices,
  clubPlans,
  customers,
  establishments,
  services,
} from "@/db/schema"
import { paymentTypeValues } from "@/db/schema/payment-type"
import { auth } from "@/middlewares/auth"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import type { DbTransaction } from "@/utils/appointment-conflicts"
import {
  canSeeCustomerPhone,
  maskCustomerPhone,
} from "@/utils/employee-permissions"
import { assertNoAutoRenewals, cancelMembership } from "@/utils/online-payments"
import { centsToReais, reaisToCents } from "@/utils/price"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"
import { AUTO_RENEW_GRACE_DAYS, getClubCoverage } from "./coverage"

const cents = z.string().regex(/^\d+$/, "Valor em centavos, ex: 9990")
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Formato YYYY-MM-DD")

const planInput = z.object({
  name: z.string().trim().min(1),
  description: z.string().nullish(),
  price: cents,
  monthlyLimit: z.number().int().min(1).nullish(),
  active: z.boolean().default(true),
  // Serviços cobertos; vazio = todos os serviços do salão.
  serviceIds: z.array(z.string().uuid()).default([]),
})

const planSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  price: z.string(),
  monthlyLimit: z.number().int().nullable(),
  active: z.boolean(),
  activeMembers: z.number().int(),
  services: z.array(z.object({ id: z.string().uuid(), name: z.string() })),
})

const memberSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["pending", "active", "canceled"]),
  paidUntil: z.string().nullable(),
  // Mensalidade automática no cartão.
  autoRenew: z.boolean(),
  createdAt: z.string(),
  customer: z.object({
    id: z.string().uuid(),
    name: z.string(),
    phoneNumber: z.string(),
  }),
  plan: z.object({
    id: z.string().uuid(),
    name: z.string(),
    price: z.string(),
  }),
})

/** Soma um mês a "YYYY-MM-DD" (31/01 vira 28 ou 29/02). */
export function addMonth(dayStr: string) {
  const [y, m, d] = dayStr.split("-").map(Number)
  const lastOfNext = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  const next = new Date(Date.UTC(y, m, Math.min(d, lastOfNext)))
  return next.toISOString().slice(0, 10)
}

export function addDays(dayStr: string, days: number) {
  const date = new Date(`${dayStr}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/**
 * Clube de assinatura (painel). Dono: ativa o clube, cria planos, gerencia
 * assinantes e registra mensalidades. Profissional: só consulta a cobertura
 * do cliente na comanda.
 */
export async function clubRoutes(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)

    typedApp.get(
      "/club",
      {
        schema: {
          tags: ["Club"],
          summary: "Clube de assinatura: situação e planos",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          response: {
            200: z.object({ enabled: z.boolean(), plans: z.array(planSchema) }),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const establishment = await db.query.establishments.findFirst({
          where: eq(establishments.id, establishmentId),
          columns: { clubEnabled: true },
        })
        const plans = await db.query.clubPlans.findMany({
          where: eq(clubPlans.establishmentId, establishmentId),
          orderBy: asc(clubPlans.price),
        })
        const members = await db
          .select({ planId: clubMemberships.planId })
          .from(clubMemberships)
          .where(
            and(
              eq(clubMemberships.establishmentId, establishmentId),
              eq(clubMemberships.status, "active")
            )
          )
        const planServices = await loadPlanServices(plans.map(p => p.id))
        return reply.send({
          enabled: establishment?.clubEnabled ?? false,
          plans: plans.map(plan => ({
            id: plan.id,
            name: plan.name,
            description: plan.description,
            price: reaisToCents(plan.price),
            monthlyLimit: plan.monthlyLimit,
            active: plan.active,
            activeMembers: members.filter(m => m.planId === plan.id).length,
            services: planServices.get(plan.id) ?? [],
          })),
        })
      }
    )

    typedApp.patch(
      "/club",
      {
        schema: {
          tags: ["Club"],
          summary: "Ativar ou desativar o clube de assinatura",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          body: z.object({ enabled: z.boolean() }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        if (!request.body.enabled) await assertNoAutoRenewals(establishmentId)
        await db
          .update(establishments)
          .set({ clubEnabled: request.body.enabled })
          .where(eq(establishments.id, establishmentId))
        return reply.status(204).send(null)
      }
    )

    typedApp.post(
      "/club/plans",
      {
        schema: {
          tags: ["Club"],
          summary: "Criar plano de assinatura",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          body: planInput,
          response: { 201: z.object({ id: z.string().uuid() }) },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { price, monthlyLimit, serviceIds, ...rest } = request.body
        const plan = await db.transaction(async tx => {
          const [created] = await tx
            .insert(clubPlans)
            .values({
              ...rest,
              establishmentId,
              price: centsToReais(price),
              monthlyLimit: monthlyLimit ?? null,
            })
            .returning({ id: clubPlans.id })
          await setPlanServices(tx, establishmentId, created.id, serviceIds)
          return created
        })
        return reply.status(201).send(plan)
      }
    )

    typedApp.put(
      "/club/plans/:id",
      {
        schema: {
          tags: ["Club"],
          summary: "Editar plano de assinatura",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({ id: z.string().uuid() }),
          body: planInput.partial(),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { price, monthlyLimit, serviceIds, ...rest } = request.body
        await db.transaction(async tx => {
          const updated = await tx
            .update(clubPlans)
            .set({
              ...rest,
              ...(price !== undefined && { price: centsToReais(price) }),
              ...(monthlyLimit !== undefined && { monthlyLimit }),
            })
            .where(
              and(
                eq(clubPlans.id, request.params.id),
                eq(clubPlans.establishmentId, establishmentId)
              )
            )
            .returning({ id: clubPlans.id })
          if (updated.length === 0) {
            throw new BadRequestError("Plano não encontrado")
          }
          if (serviceIds !== undefined) {
            await setPlanServices(
              tx,
              establishmentId,
              request.params.id,
              serviceIds
            )
          }
        })
        return reply.status(204).send(null)
      }
    )

    typedApp.get(
      "/club/members",
      {
        schema: {
          tags: ["Club"],
          summary: "Assinantes do clube",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          response: { 200: z.array(memberSchema) },
        },
      },
      async (request, reply) => {
        const { establishmentId, employeePermissions } =
          await request.getCurrentEstablishmentId()
        const showPhone = canSeeCustomerPhone(employeePermissions)
        const rows = await db
          .select({
            id: clubMemberships.id,
            status: clubMemberships.status,
            paidUntil: clubMemberships.paidUntil,
            autoRenew: clubMemberships.autoRenew,
            createdAt: clubMemberships.createdAt,
            customerId: customers.id,
            customerName: customers.name,
            customerPhone: customers.phoneNumber,
            planId: clubPlans.id,
            planName: clubPlans.name,
            planPrice: clubPlans.price,
          })
          .from(clubMemberships)
          .innerJoin(customers, eq(clubMemberships.customerId, customers.id))
          .innerJoin(clubPlans, eq(clubMemberships.planId, clubPlans.id))
          .where(eq(clubMemberships.establishmentId, establishmentId))
          .orderBy(asc(clubMemberships.status), desc(clubMemberships.createdAt))
        return reply.send(
          rows.map(row => ({
            id: row.id,
            status: row.status,
            paidUntil: row.paidUntil,
            autoRenew: row.autoRenew,
            createdAt: row.createdAt.toISOString(),
            customer: {
              id: row.customerId,
              name: row.customerName,
              phoneNumber: showPhone
                ? row.customerPhone
                : maskCustomerPhone(row.customerPhone),
            },
            plan: {
              id: row.planId,
              name: row.planName,
              price: reaisToCents(row.planPrice),
            },
          }))
        )
      }
    )

    // O dono cadastra o assinante direto no painel (fica aguardando o
    // primeiro pagamento).
    typedApp.post(
      "/club/members",
      {
        schema: {
          tags: ["Club"],
          summary: "Adicionar assinante",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          body: z.object({
            customerId: z.string().uuid(),
            planId: z.string().uuid(),
          }),
          response: { 201: z.object({ id: z.string().uuid() }) },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const id = await createMembership({
          establishmentId,
          ...request.body,
        })
        return reply.status(201).send({ id })
      }
    )

    // Registra uma mensalidade: ativa a assinatura e empurra o "pago até" um
    // mês, a partir do vencimento atual (se ainda em dia) ou da data paga.
    typedApp.post(
      "/club/members/:id/payments",
      {
        schema: {
          tags: ["Club"],
          summary: "Registrar mensalidade paga",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            paymentType: z
              .enum(paymentTypeValues)
              .exclude(["package", "loyalty", "subscription"]),
            date: day,
          }),
          response: { 200: z.object({ paidUntil: z.string() }) },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { paymentType, date } = request.body
        const { periodEnd } = await db.transaction(tx =>
          registerClubPayment(tx, {
            establishmentId,
            membershipId: request.params.id,
            paymentType,
            date,
          })
        )
        return reply.send({ paidUntil: periodEnd })
      }
    )

    typedApp.post(
      "/club/members/:id/cancel",
      {
        schema: {
          tags: ["Club"],
          summary: "Cancelar assinatura",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({ id: z.string().uuid() }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        // Para a cobrança no cartão e devolve a parte não usada do que foi
        // pago online.
        await cancelMembership(
          { establishmentId, membershipId: request.params.id },
          request.log
        )
        return reply.status(204).send(null)
      }
    )

    // Usado pela comanda (dono e profissional).
    typedApp.get(
      "/club/coverage",
      {
        schema: {
          tags: ["Club"],
          summary: "Assinatura do cliente cobrindo um dia",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          querystring: z.object({
            customerId: z.string().uuid(),
            date: day,
          }),
          response: {
            200: z.object({
              coverage: z
                .object({
                  planName: z.string(),
                  paidUntil: z.string(),
                  monthlyLimit: z.number().nullable(),
                  serviceIds: z.array(z.string().uuid()).nullable(),
                  usedThisMonth: z.number(),
                  covered: z.boolean(),
                })
                .nullable(),
              // Assinatura aguardando o primeiro pagamento: a comanda cobra
              // a mensalidade no primeiro serviço do plano e ela é ativada.
              pending: z
                .object({
                  planName: z.string(),
                  // Centavos.
                  price: z.string(),
                  monthlyLimit: z.number().nullable(),
                  serviceIds: z.array(z.string().uuid()).nullable(),
                })
                .nullable(),
            }),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const pending = await findPendingMembership(db, {
          establishmentId,
          customerId: request.query.customerId,
        })
        const coverage = await getClubCoverage(db, {
          establishmentId,
          customerId: request.query.customerId,
          day: request.query.date,
        })
        return reply.send({
          coverage: coverage && {
            planName: coverage.planName,
            paidUntil: coverage.paidUntil,
            monthlyLimit: coverage.monthlyLimit,
            serviceIds: coverage.serviceIds,
            usedThisMonth: coverage.usedThisMonth,
            covered: coverage.covered,
          },
          pending: pending && {
            planName: pending.planName,
            price: reaisToCents(pending.price),
            monthlyLimit: pending.monthlyLimit,
            serviceIds: pending.serviceIds,
          },
        })
      }
    )
  })
}

/** Serviços de cada plano (id e nome); plano fora do mapa cobre todos. */
export async function loadPlanServices(planIds: string[]) {
  const map = new Map<string, { id: string; name: string }[]>()
  if (planIds.length === 0) return map
  const rows = await db
    .select({
      planId: clubPlanServices.planId,
      id: services.id,
      name: services.name,
    })
    .from(clubPlanServices)
    .innerJoin(services, eq(clubPlanServices.serviceId, services.id))
    .where(inArray(clubPlanServices.planId, planIds))
    .orderBy(asc(services.name))
  for (const row of rows) {
    const list = map.get(row.planId) ?? []
    list.push({ id: row.id, name: row.name })
    map.set(row.planId, list)
  }
  return map
}

/** Troca os serviços do plano (só serviços do próprio salão). */
async function setPlanServices(
  tx: DbTransaction,
  establishmentId: string,
  planId: string,
  serviceIds: string[]
) {
  const unique = [...new Set(serviceIds)]
  if (unique.length > 0) {
    const found = await tx
      .select({ id: services.id })
      .from(services)
      .where(
        and(
          inArray(services.id, unique),
          eq(services.establishmentId, establishmentId),
          isNull(services.deletedAt)
        )
      )
    if (found.length !== unique.length) {
      throw new BadRequestError("Serviço não encontrado")
    }
  }
  await tx.delete(clubPlanServices).where(eq(clubPlanServices.planId, planId))
  if (unique.length > 0) {
    await tx
      .insert(clubPlanServices)
      .values(unique.map(serviceId => ({ planId, serviceId })))
  }
}

/**
 * Cria a assinatura "aguardando pagamento". Recusa se o cliente já tem uma
 * em andamento (pendente ou ativa).
 */
export async function createMembership(input: {
  establishmentId: string
  customerId: string
  planId: string
}) {
  const plan = await db.query.clubPlans.findFirst({
    where: and(
      eq(clubPlans.id, input.planId),
      eq(clubPlans.establishmentId, input.establishmentId),
      eq(clubPlans.active, true)
    ),
    columns: { id: true },
  })
  if (!plan) throw new BadRequestError("Plano não encontrado")
  const customer = await db.query.customers.findFirst({
    where: and(
      eq(customers.id, input.customerId),
      eq(customers.establishmentId, input.establishmentId),
      isNull(customers.deletedAt)
    ),
    columns: { id: true },
  })
  if (!customer) throw new BadRequestError("Cliente não encontrado")
  const existing = await db.query.clubMemberships.findFirst({
    where: and(
      eq(clubMemberships.customerId, input.customerId),
      eq(clubMemberships.establishmentId, input.establishmentId),
      inArray(clubMemberships.status, ["pending", "active"])
    ),
    columns: { id: true },
  })
  if (existing) {
    throw new BadRequestError("Este cliente já tem uma assinatura")
  }
  const [membership] = await db
    .insert(clubMemberships)
    .values({ ...input, status: "pending" })
    .returning({ id: clubMemberships.id })
  return membership.id
}

/**
 * Registra uma mensalidade: ativa a assinatura e empurra o "pago até" um
 * mês, a partir do vencimento atual (se ainda em dia) ou da data paga. Usado
 * pelo painel e pela comanda (primeira mensalidade cobrada no atendimento).
 */
export async function registerClubPayment(
  tx: DbTransaction,
  input: {
    establishmentId: string
    membershipId: string
    paymentType: Exclude<
      (typeof paymentTypeValues)[number],
      "package" | "loyalty" | "subscription"
    >
    date: string
    // Pago pelo Mercado Pago (utils/online-payments.ts), com o valor cobrado.
    online?: { amount: string }
  }
) {
  const { establishmentId, paymentType, date } = input
  const [membership] = await tx
    .select({
      id: clubMemberships.id,
      status: clubMemberships.status,
      paidUntil: clubMemberships.paidUntil,
      autoRenew: clubMemberships.autoRenew,
      customerId: clubMemberships.customerId,
      planName: clubPlans.name,
      price: clubPlans.price,
    })
    .from(clubMemberships)
    .innerJoin(clubPlans, eq(clubMemberships.planId, clubPlans.id))
    .where(
      and(
        eq(clubMemberships.id, input.membershipId),
        eq(clubMemberships.establishmentId, establishmentId)
      )
    )
    .for("update")
  if (!membership) throw new BadRequestError("Assinatura não encontrada")
  if (membership.status === "canceled") {
    throw new BadRequestError("Assinatura cancelada")
  }
  // Cobrança automática sai logo depois do vencimento: dentro da tolerância,
  // o novo mês emenda no anterior.
  const validFrom = membership.autoRenew
    ? addDays(date, -AUTO_RENEW_GRACE_DAYS)
    : date
  const stillValid =
    membership.paidUntil !== null && membership.paidUntil >= validFrom
  const periodStart = stillValid
    ? addDays(membership.paidUntil as string, 1)
    : date
  const periodEnd = addDays(addMonth(periodStart), -1)
  await tx.insert(clubPayments).values({
    establishmentId,
    membershipId: membership.id,
    customerId: membership.customerId,
    planName: membership.planName,
    amount: input.online?.amount ?? membership.price,
    paymentType,
    online: !!input.online,
    paidAt: date,
    periodStart,
    periodEnd,
  })
  await tx
    .update(clubMemberships)
    .set({ status: "active", paidUntil: periodEnd })
    .where(eq(clubMemberships.id, membership.id))
  return { periodStart, periodEnd }
}

/** Assinatura aguardando o primeiro pagamento, com o plano. */
export async function findPendingMembership(
  executor: typeof db | DbTransaction,
  input: { establishmentId: string; customerId: string }
) {
  const [membership] = await executor
    .select({
      id: clubMemberships.id,
      planId: clubPlans.id,
      planName: clubPlans.name,
      price: clubPlans.price,
      monthlyLimit: clubPlans.monthlyLimit,
    })
    .from(clubMemberships)
    .innerJoin(clubPlans, eq(clubMemberships.planId, clubPlans.id))
    .where(
      and(
        eq(clubMemberships.establishmentId, input.establishmentId),
        eq(clubMemberships.customerId, input.customerId),
        eq(clubMemberships.status, "pending")
      )
    )
    .limit(1)
  if (!membership) return null
  const planServices = await executor
    .select({ serviceId: clubPlanServices.serviceId })
    .from(clubPlanServices)
    .where(eq(clubPlanServices.planId, membership.planId))
  return {
    ...membership,
    serviceIds:
      planServices.length > 0 ? planServices.map(row => row.serviceId) : null,
  }
}
