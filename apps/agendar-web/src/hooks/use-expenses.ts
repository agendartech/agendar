import { useQuery } from "@tanstack/react-query"
import { type ExpensesParams, getExpenses } from "@/http/expenses/expenses"
import { queryKeys } from "@/lib/query-keys"

export function useExpenses(params: ExpensesParams) {
  return useQuery({
    queryKey: queryKeys.expensesReport(params),
    queryFn: () => getExpenses(params),
  })
}
