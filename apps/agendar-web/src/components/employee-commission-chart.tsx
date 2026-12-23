import { HorizontalBarChart } from "@/components/horizontal-bar-chart"
import { useEmployeeCommission } from "@/hooks/use-employee-commission"
import type { GetEmployeeCommissionParams } from "@/http/reports/get-employee-commission"
import { formatPriceFromCents } from "@/lib/utils"

export function EmployeeCommissionChart({
  params,
}: {
  params: GetEmployeeCommissionParams
}) {
  const { data, isLoading, isError } = useEmployeeCommission(params)

  return (
    <HorizontalBarChart
      title="Comissão por Profissional"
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
