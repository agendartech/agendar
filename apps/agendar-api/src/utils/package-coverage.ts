import { and, asc, count, eq, gt, gte, inArray, isNull, or } from "drizzle-orm"
import type { db } from "@/db"
import {
  appointments,
  customerServicePackages,
  packageItems,
} from "@/db/schema"
import type { DbTransaction } from "@/utils/appointment-conflicts"

type Executor = typeof db | DbTransaction

/**
 * Pacotes já pagos do cliente que ainda têm sessão livre: saldo restante
 * menos os agendamentos ainda abertos que já estão presos ao pacote.
 * Vem do mais antigo para o mais novo, com os serviços de cada um.
 */
export async function getOpenPackages(executor: Executor, customerId: string) {
  const rows = await executor
    .select({
      id: customerServicePackages.id,
      servicePackageId: customerServicePackages.servicePackageId,
      remainingSessions: customerServicePackages.remainingSessions,
      totalSessions: customerServicePackages.totalSessions,
    })
    .from(customerServicePackages)
    .where(
      and(
        eq(customerServicePackages.customerId, customerId),
        eq(customerServicePackages.paid, true),
        gt(customerServicePackages.remainingSessions, 0),
        or(
          isNull(customerServicePackages.expiresAt),
          gte(customerServicePackages.expiresAt, new Date())
        )
      )
    )
    .orderBy(asc(customerServicePackages.purchasedAt))
  if (rows.length === 0) return []

  const ids = rows.map(row => row.id)
  const [reserved, items] = await Promise.all([
    executor
      .select({
        packageId: appointments.customerServicePackageId,
        total: count(),
      })
      .from(appointments)
      .where(
        and(
          inArray(appointments.customerServicePackageId, ids),
          eq(appointments.status, "scheduled")
        )
      )
      .groupBy(appointments.customerServicePackageId),
    executor
      .select({
        packageId: packageItems.packageId,
        serviceId: packageItems.serviceId,
      })
      .from(packageItems)
      .where(
        inArray(
          packageItems.packageId,
          rows.map(row => row.servicePackageId)
        )
      ),
  ])

  return rows
    .map(row => {
      const taken = reserved.find(r => r.packageId === row.id)?.total ?? 0
      return {
        id: row.id,
        servicePackageId: row.servicePackageId,
        remainingSessions: row.remainingSessions,
        totalSessions: row.totalSessions,
        free: row.remainingSessions - taken,
        serviceIds: items
          .filter(item => item.packageId === row.servicePackageId)
          .map(item => item.serviceId),
      }
    })
    .filter(row => row.free > 0)
}

/**
 * Pacotes comprados que ainda aguardam pagamento, com o saldo livre (sessões
 * menos agendamentos abertos presos a eles). Agendamentos de serviços do
 * pacote já se prendem a ele; a comanda cobra o pacote uma vez e, ao fechar,
 * o pacote fica pago. `booked` diz se já há agendamento preso (o valor do
 * pacote já está para ser cobrado nele).
 */
export async function getPendingPackages(
  executor: Executor,
  customerId: string
) {
  const rows = await executor
    .select({
      id: customerServicePackages.id,
      servicePackageId: customerServicePackages.servicePackageId,
      remainingSessions: customerServicePackages.remainingSessions,
    })
    .from(customerServicePackages)
    .where(
      and(
        eq(customerServicePackages.customerId, customerId),
        eq(customerServicePackages.paid, false),
        gt(customerServicePackages.remainingSessions, 0)
      )
    )
    .orderBy(asc(customerServicePackages.purchasedAt))
  if (rows.length === 0) return []
  const ids = rows.map(row => row.id)
  const [scheduled, items] = await Promise.all([
    executor
      .select({
        packageId: appointments.customerServicePackageId,
        total: count(),
      })
      .from(appointments)
      .where(
        and(
          inArray(appointments.customerServicePackageId, ids),
          eq(appointments.status, "scheduled")
        )
      )
      .groupBy(appointments.customerServicePackageId),
    executor
      .select({
        packageId: packageItems.packageId,
        serviceId: packageItems.serviceId,
      })
      .from(packageItems)
      .where(
        inArray(
          packageItems.packageId,
          rows.map(row => row.servicePackageId)
        )
      ),
  ])
  return rows.map(row => {
    const taken = scheduled.find(r => r.packageId === row.id)?.total ?? 0
    return {
      id: row.id,
      servicePackageId: row.servicePackageId,
      booked: taken > 0,
      remainingSessions: row.remainingSessions,
      free: row.remainingSessions - taken,
      serviceIds: items
        .filter(item => item.packageId === row.servicePackageId)
        .map(item => item.serviceId),
    }
  })
}

/**
 * Pacote que cobre o serviço ao agendar: primeiro um pacote pago com sessão
 * livre; sem ele, um pacote comprado e ainda não pago com sessão livre (a
 * comanda cobra o pacote uma vez, na primeira sessão).
 */
export async function findCoveringPackage(
  executor: Executor,
  input: { customerId: string; serviceId: string }
) {
  const open = await getOpenPackages(executor, input.customerId)
  const paid = open.find(pkg => pkg.serviceIds.includes(input.serviceId))
  if (paid) return { id: paid.id, paid: true }
  const pending = await getPendingPackages(executor, input.customerId)
  const unpaid = pending.find(
    pkg => pkg.free > 0 && pkg.serviceIds.includes(input.serviceId)
  )
  return unpaid ? { id: unpaid.id, paid: false } : null
}
