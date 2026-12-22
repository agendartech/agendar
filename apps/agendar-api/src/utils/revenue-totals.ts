import { and, eq, gte, lte, sql } from "drizzle-orm"
import { db } from "@/db"
import {
  appointments,
  clubPayments,
  employeeServices,
  employees,
  productSales,
} from "@/db/schema"

const toCents = (reais: string | undefined) =>
  Math.round(Number.parseFloat(reais ?? "0") * 100)

/**
 * Receitas, custo dos produtos e comissões do período, em centavos. É a base
 * da Receita Líquida e do lucro depois das despesas, para os dois baterem.
 */
export async function getRevenueTotals(
  establishmentId: string,
  startDate: string,
  endDate: string
) {
  const completed = and(
    eq(appointments.establishmentId, establishmentId),
    eq(appointments.status, "completed"),
    gte(appointments.date, startDate),
    lte(appointments.date, endDate)
  )

  const [services] = await db
    .select({
      total: sql<string>`COALESCE(SUM(${appointments.paymentAmount}), 0)`,
    })
    .from(appointments)
    .where(completed)

  const commissionRows = await db
    .select({
      name: employees.name,
      total: sql<string>`COALESCE(SUM(COALESCE(${appointments.commissionBase}, ${appointments.paymentAmount}) * ${employeeServices.commission}), 0)`,
    })
    .from(appointments)
    .innerJoin(
      employeeServices,
      and(
        eq(appointments.employeeId, employeeServices.employeeId),
        eq(appointments.serviceId, employeeServices.serviceId)
      )
    )
    .innerJoin(employees, eq(employees.id, appointments.employeeId))
    .where(completed)
    .groupBy(employees.id, employees.name)

  // Só produtos pagos: item aberto na comanda ainda não é receita.
  const [products] = await db
    .select({
      revenue: sql<string>`COALESCE(SUM(${productSales.quantity} * ${productSales.unitPrice}), 0)`,
      cost: sql<string>`COALESCE(SUM(${productSales.quantity} * ${productSales.unitCost}), 0)`,
    })
    .from(productSales)
    .where(
      and(
        eq(productSales.establishmentId, establishmentId),
        eq(productSales.paid, true),
        gte(productSales.saleDate, startDate),
        lte(productSales.saleDate, endDate)
      )
    )

  const [club] = await db
    .select({ total: sql<string>`COALESCE(SUM(${clubPayments.amount}), 0)` })
    .from(clubPayments)
    .where(
      and(
        eq(clubPayments.establishmentId, establishmentId),
        gte(clubPayments.paidAt, startDate),
        lte(clubPayments.paidAt, endDate)
      )
    )

  const commissions = commissionRows
    .map(row => ({ name: row.name, amount: toCents(row.total) }))
    .filter(row => row.amount > 0)
    .sort((a, b) => b.amount - a.amount)

  const revenue =
    toCents(services?.total) + toCents(products?.revenue) + toCents(club?.total)
  const productCost = toCents(products?.cost)
  const commissionTotal = commissions.reduce((sum, row) => sum + row.amount, 0)

  return {
    revenue,
    productCost,
    commissions,
    commissionTotal,
    netRevenue: revenue - productCost - commissionTotal,
  }
}
