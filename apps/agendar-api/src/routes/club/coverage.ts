import { and, count, desc, eq, gte, lte } from "drizzle-orm"
import type { db } from "@/db"
import {
  appointments,
  clubMemberships,
  clubPlanServices,
  clubPlans,
  establishments,
} from "@/db/schema"
import type { DbTransaction } from "@/utils/appointment-conflicts"

type Executor = typeof db | DbTransaction

export interface ClubCoverage {
  membershipId: string
  planName: string
  paidUntil: string
  monthlyLimit: number | null
  /** Serviços cobertos; null = todos. */
  serviceIds: string[] | null
  usedThisMonth: number
  /** Ainda pode usar a assinatura neste dia (dentro do limite do mês). */
  covered: boolean
}

function monthRange(day: string) {
  const [year, month] = day.split("-").map(Number)
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const mm = String(month).padStart(2, "0")
  return { start: `${year}-${mm}-01`, end: `${year}-${mm}-${last}` }
}

/**
 * Assinatura ativa do cliente cobrindo o dia (`paidUntil >= day`), com o uso
 * do mês: atendimentos concluídos com pagamento "subscription". Só vale com
 * o clube ativado pelo dono.
 */
export async function getClubCoverage(
  executor: Executor,
  input: { establishmentId: string; customerId: string; day: string }
): Promise<ClubCoverage | null> {
  const establishment = await executor.query.establishments.findFirst({
    where: eq(establishments.id, input.establishmentId),
    columns: { clubEnabled: true },
  })
  if (!establishment?.clubEnabled) return null

  const [membership] = await executor
    .select({
      id: clubMemberships.id,
      planId: clubMemberships.planId,
      paidUntil: clubMemberships.paidUntil,
      planName: clubPlans.name,
      monthlyLimit: clubPlans.monthlyLimit,
    })
    .from(clubMemberships)
    .innerJoin(clubPlans, eq(clubMemberships.planId, clubPlans.id))
    .where(
      and(
        eq(clubMemberships.establishmentId, input.establishmentId),
        eq(clubMemberships.customerId, input.customerId),
        eq(clubMemberships.status, "active"),
        gte(clubMemberships.paidUntil, input.day)
      )
    )
    .orderBy(desc(clubMemberships.paidUntil))
    .limit(1)
  if (!membership?.paidUntil) return null

  const planServices = await executor
    .select({ serviceId: clubPlanServices.serviceId })
    .from(clubPlanServices)
    .where(eq(clubPlanServices.planId, membership.planId))
  const serviceIds =
    planServices.length > 0 ? planServices.map(row => row.serviceId) : null

  const { start, end } = monthRange(input.day)
  const [{ used }] = await executor
    .select({ used: count() })
    .from(appointments)
    .where(
      and(
        eq(appointments.establishmentId, input.establishmentId),
        eq(appointments.customerId, input.customerId),
        eq(appointments.status, "completed"),
        eq(appointments.paymentType, "subscription"),
        gte(appointments.date, start),
        lte(appointments.date, end)
      )
    )

  return {
    membershipId: membership.id,
    planName: membership.planName,
    paidUntil: membership.paidUntil,
    monthlyLimit: membership.monthlyLimit,
    serviceIds,
    usedThisMonth: used,
    covered: membership.monthlyLimit === null || used < membership.monthlyLimit,
  }
}
