import { and, asc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm"
import { db } from "@/db"
import {
  employeeSalaries,
  employees,
  expenseAmounts,
  expenses,
} from "@/db/schema"
import { monthOf, monthShares } from "@/utils/months"
import { getRevenueTotals } from "@/utils/revenue-totals"

const cents = (reais: string) => Number.parseFloat(reais) * 100

const sum = (items: { amount: number }[]) =>
  items.reduce((total, item) => total + item.amount, 0)

/**
 * Despesas do período, por grupo, e o lucro depois delas. Fixas e folha são
 * mensais: em período que não fecha o mês entram na proporção dos dias.
 */
export async function getExpensesReport(
  establishmentId: string,
  startDate: string,
  endDate: string
) {
  const months = monthShares(startDate, endDate)
  const firstMonth = monthOf(startDate)

  const rows = await db
    .select()
    .from(expenses)
    .where(
      and(
        eq(expenses.establishmentId, establishmentId),
        lte(expenses.startsOn, endDate),
        or(
          and(eq(expenses.kind, "variable"), gte(expenses.startsOn, startDate)),
          and(
            eq(expenses.kind, "fixed"),
            or(isNull(expenses.endMonth), gte(expenses.endMonth, firstMonth))
          )
        )
      )
    )
    .orderBy(asc(expenses.startsOn), asc(expenses.name))

  const amountRows = rows.length
    ? await db
        .select()
        .from(expenseAmounts)
        .where(
          inArray(
            expenseAmounts.expenseId,
            rows.map(row => row.id)
          )
        )
        .orderBy(asc(expenseAmounts.month))
    : []
  const amountsByExpense = new Map<string, typeof amountRows>()
  for (const row of amountRows) {
    const list = amountsByExpense.get(row.expenseId) ?? []
    list.push(row)
    amountsByExpense.set(row.expenseId, list)
  }

  const items = rows.map(expense => {
    const amounts = amountsByExpense.get(expense.id) ?? []
    let total = 0
    if (expense.kind === "variable") {
      total = cents(amounts[0]?.amount ?? "0")
    } else {
      for (const { month, share } of months) {
        if (month < expense.startsOn) continue
        if (expense.endMonth && month > expense.endMonth) continue
        const current = amounts.filter(row => row.month <= month).at(-1)
        total += cents(current?.amount ?? "0") * share
      }
    }
    return {
      id: expense.id,
      name: expense.name,
      kind: expense.kind,
      startsOn: expense.startsOn,
      amount: Math.round(total),
    }
  })

  const salaryRows = await db
    .select({
      id: employeeSalaries.id,
      employeeId: employeeSalaries.employeeId,
      savedName: employeeSalaries.employeeName,
      name: employees.name,
      amount: employeeSalaries.amount,
      startMonth: employeeSalaries.startMonth,
      endMonth: employeeSalaries.endMonth,
    })
    .from(employeeSalaries)
    .leftJoin(employees, eq(employees.id, employeeSalaries.employeeId))
    .where(
      and(
        eq(employeeSalaries.establishmentId, establishmentId),
        lte(employeeSalaries.startMonth, endDate),
        or(
          isNull(employeeSalaries.endMonth),
          gte(employeeSalaries.endMonth, firstMonth)
        )
      )
    )

  // Quem mudou de salário no período tem mais de uma linha: soma por pessoa.
  const payrollByPerson = new Map<string, { name: string; amount: number }>()
  for (const row of salaryRows) {
    const key = row.employeeId ?? row.id
    const person = payrollByPerson.get(key) ?? {
      name: row.name ?? row.savedName,
      amount: 0,
    }
    for (const { month, share } of months) {
      if (month < row.startMonth) continue
      if (row.endMonth && month > row.endMonth) continue
      person.amount += cents(row.amount) * share
    }
    payrollByPerson.set(key, person)
  }

  const fixed = items.filter(item => item.kind === "fixed")
  const variable = items.filter(item => item.kind === "variable")
  const payroll = [...payrollByPerson.values()]
    .map(person => ({ ...person, amount: Math.round(person.amount) }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))

  const totals = await getRevenueTotals(establishmentId, startDate, endDate)
  const fixedTotal = sum(fixed)
  const variableTotal = sum(variable)
  const payrollTotal = sum(payroll)

  return {
    revenue: totals.revenue,
    revenueBySource: totals.revenueBySource,
    productCost: totals.productCost,
    fixed,
    variable,
    commissions: totals.commissions,
    payroll,
    fixedTotal,
    variableTotal,
    commissionTotal: totals.commissionTotal,
    payrollTotal,
    total: fixedTotal + variableTotal + totals.commissionTotal + payrollTotal,
    // A receita líquida já desconta as comissões e o custo dos produtos.
    profit: totals.netRevenue - fixedTotal - variableTotal - payrollTotal,
  }
}
