import { api } from "@/lib/api-client"

export type ExpenseKind = "fixed" | "variable"

/** Valores do relatório em centavos, somados no período. */
export interface NamedAmount {
  name: string
  amount: number
}

export interface Expense extends NamedAmount {
  id: string
  kind: ExpenseKind
  /** Fixa: dia 1 do primeiro mês. Variável: dia da despesa. */
  startsOn: string
}

export interface ExpensesReport {
  revenue: number
  /** As partes somam `revenue`. */
  revenueBySource: {
    services: number
    products: number
    subscriptions: number
    packages: number
  }
  productCost: number
  fixed: Expense[]
  variable: Expense[]
  /** Calculadas pela API; não são editáveis. */
  commissions: NamedAmount[]
  payroll: NamedAmount[]
  fixedTotal: number
  variableTotal: number
  commissionTotal: number
  payrollTotal: number
  total: number
  profit: number
}

export interface ExpensesParams {
  startDate: string
  endDate: string
}

export async function getExpenses(params: ExpensesParams) {
  const response = await api.get<ExpensesReport>("/expenses", { params })
  return response.data
}

export async function createExpense(input: {
  name: string
  kind: ExpenseKind
  amount: string
  date: string
}) {
  await api.post("/expenses", input)
}

export async function updateExpense({
  id,
  ...input
}: {
  id: string
  name: string
  amount: string
  date: string
  scope?: "month" | "onward"
}) {
  await api.put(`/expenses/${id}`, input)
}

/** Com `from`, a fixa para de repetir nesse mês e mantém os anteriores. */
export async function deleteExpense({
  id,
  from,
}: {
  id: string
  from?: string
}) {
  await api.delete(`/expenses/${id}`, { params: { from } })
}
