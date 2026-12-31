import { and, eq, gte, lte, sql } from "drizzle-orm"
import { db } from "@/db"
import {
  appointments,
  clubPayments,
  employees,
  productSales,
} from "@/db/schema"
import { commissionSql } from "@/utils/commission-sql"

const toCents = (reais: string | undefined) =>
  Math.round(Number.parseFloat(reais ?? "0") * 100)

/**
 * Receitas, custo dos produtos e comissões do período, em centavos. O
 * `netRevenue` daqui ainda não desconta despesas nem folha: quem desconta é o
 * relatório de despesas (routes/expenses/get-report.ts).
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
      total: sql<string>`COALESCE(SUM(${commissionSql}), 0)`,
    })
    .from(appointments)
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

  // Pacotes pagos ficam na mesma tabela das mensalidades, sem assinatura e
  // com o nome "Pacote: ..." (utils/package-purchase.ts).
  const isPackage = sql`${clubPayments.membershipId} IS NULL AND ${clubPayments.planName} LIKE 'Pacote: %'`
  const [club] = await db
    .select({
      total: sql<string>`COALESCE(SUM(${clubPayments.amount}), 0)`,
      packages: sql<string>`COALESCE(SUM(${clubPayments.amount}) FILTER (WHERE ${isPackage}), 0)`,
    })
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

  const packageRevenue = toCents(club?.packages)
  const revenueBySource = {
    services: toCents(services?.total),
    products: toCents(products?.revenue),
    subscriptions: toCents(club?.total) - packageRevenue,
    packages: packageRevenue,
  }
  const revenue =
    revenueBySource.services +
    revenueBySource.products +
    revenueBySource.subscriptions +
    revenueBySource.packages
  const productCost = toCents(products?.cost)
  const commissionTotal = commissions.reduce((sum, row) => sum + row.amount, 0)

  return {
    revenue,
    revenueBySource,
    productCost,
    commissions,
    commissionTotal,
    netRevenue: revenue - productCost - commissionTotal,
  }
}
