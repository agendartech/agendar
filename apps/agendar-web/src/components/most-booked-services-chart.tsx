import { PieChartCard } from "@/components/pie-chart-card"
import { useMostBookedServices } from "@/hooks/use-most-booked-services"
import type { GetMostBookedServicesParams } from "@/http/reports/get-most-booked-services"

export function MostBookedServicesChart({
  params,
}: {
  params: GetMostBookedServicesParams
}) {
  const { data, isLoading, isError } = useMostBookedServices(params)

  return (
    <PieChartCard
      title="Serviços Mais Agendados"
      data={(data?.items ?? []).map(item => ({
        label: item.service,
        value: item.totalBookings,
      }))}
      isLoading={isLoading}
      isError={isError}
    />
  )
}
