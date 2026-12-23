import { PieChartCard } from "@/components/pie-chart-card"
import { useTopServices } from "@/hooks/use-top-services"
import type { GetTopServicesParams } from "@/http/reports/get-top-services"
import { formatPriceFromCents } from "@/lib/utils"

export function TopServicesChart({ params }: { params: GetTopServicesParams }) {
  const { data, isLoading, isError } = useTopServices(params)

  return (
    <PieChartCard
      title="Serviços mais rentáveis"
      data={(data?.items ?? []).map(item => ({
        label: item.service,
        value: Number(item.totalRevenueInCents),
      }))}
      isLoading={isLoading}
      isError={isError}
      formatValue={value => formatPriceFromCents(String(value))}
    />
  )
}
