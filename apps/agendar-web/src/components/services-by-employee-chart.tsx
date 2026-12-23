import { PieChartCard } from "@/components/pie-chart-card"
import { useServicesByEmployee } from "@/hooks/use-services-by-employee"
import type { GetServicesByEmployeeParams } from "@/http/reports/get-services-by-employee"

export function ServicesByEmployeeChart({
  params,
}: {
  params: GetServicesByEmployeeParams
}) {
  const { data, isLoading, isError } = useServicesByEmployee(params)

  return (
    <PieChartCard
      title="Serviços por Profissional"
      data={(data?.items ?? []).map(item => ({
        label: item.employee,
        value: item.totalBookings,
      }))}
      isLoading={isLoading}
      isError={isError}
    />
  )
}
