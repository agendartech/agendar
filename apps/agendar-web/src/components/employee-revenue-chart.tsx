import { HorizontalBarChart } from "@/components/horizontal-bar-chart"
import { useEmployeeRevenue } from "@/hooks/use-employee-revenue"
import type { GetEmployeeCommissionParams } from "@/http/reports/get-employee-revenue"
import { formatPriceFromCents } from "@/lib/utils"

export function EmployeeRevenueChart({
  params,
}: {
  params: GetEmployeeCommissionParams
}) {
  const { data, isLoading, isError } = useEmployeeRevenue(params)

  return (
    <HorizontalBarChart
      title="Receita por Profissional"
      data={(data?.items ?? []).map(item => ({
        label: item.employee,
        value: Number(item.revenueInCents),
      }))}
      isLoading={isLoading}
      isError={isError}
      formatValue={value => formatPriceFromCents(String(value))}
    />
  )
}
