import { useState } from "react"
import { ChartCard, ChartCardMessage } from "@/components/chart-card"
import { ColumnChart } from "@/components/column-chart"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useMonthlyServices } from "@/hooks/use-monthly-services"
import { useServices } from "@/hooks/use-services"

const TITLE = "Serviços Mensais"

// A API devolve os 12 meses do ano atual, em ordem.
const months = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
]

export function MonthlyServicesChart() {
  const [selectedService, setSelectedService] = useState("all")
  const { data: services, isLoading: isLoadingServices } = useServices()
  const { data, isLoading, isError } = useMonthlyServices({
    serviceId: selectedService === "all" ? undefined : selectedService,
  })

  if (isLoading || isLoadingServices || isError || !data) {
    return (
      <ChartCardMessage
        title={TITLE}
        isLoading={isLoading || isLoadingServices}
        isError={isError}
      />
    )
  }

  return (
    <ChartCard
      title={TITLE}
      className="max-w-[600px]"
      action={
        <Select value={selectedService} onValueChange={setSelectedService}>
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder="Selecione um serviço" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os serviços</SelectItem>
            {services?.map(service => (
              <SelectItem key={service.id} value={service.id}>
                {service.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    >
      <ColumnChart
        data={data.items.map((item, index) => ({
          key: item.month,
          label: months[index].slice(0, 3),
          value: item.value,
          description: `${months[index]}: ${item.value}`,
        }))}
        color="#3B82F6"
        showValues
        wholeNumbers
      />
    </ChartCard>
  )
}
