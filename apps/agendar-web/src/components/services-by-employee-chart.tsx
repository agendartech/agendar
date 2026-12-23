import * as React from "react"
import { Pie, PieChart } from "recharts"

import { PieChartLegend } from "@/components/pie-chart-legend"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { useServicesByEmployee } from "@/hooks/use-services-by-employee"
import type { GetServicesByEmployeeParams } from "@/http/reports/get-services-by-employee"
import { abbreviateName } from "@/lib/utils"

interface ServicesByEmployeeChartProps {
  params: GetServicesByEmployeeParams
}

export function ServicesByEmployeeChart({
  params,
}: ServicesByEmployeeChartProps) {
  const { data, isLoading, isError } = useServicesByEmployee(params)

  const { chartData, chartConfig } = React.useMemo(() => {
    if (!data?.items) {
      return {
        chartData: [],
        chartConfig: {
          totalBookings: { label: "Agendamentos" },
        } satisfies ChartConfig,
      }
    }

    const config: ChartConfig = {
      totalBookings: { label: "Agendamentos" },
    }

    const chartData = data.items.map((item, index) => {
      // Chave por posição: nome com espaço, "+" ou parênteses não vale como
      // variável CSS (a fatia saía preta) e dois nomes iguais se misturavam.
      const employeeKey = `item_${index}`
      config[employeeKey] = {
        label: abbreviateName(item.employee),
        color: `var(--chart-${(index % 7) + 1})`,
      }

      return {
        employee: employeeKey,
        totalBookings: item.totalBookings,
        fill: `var(--color-${employeeKey})`,
      }
    })

    return { chartData, chartConfig: config }
  }, [data])

  if (isLoading) {
    return (
      <Card className="flex flex-col">
        <CardHeader className="items-center pb-0">
          <CardTitle>Agendamentos por Funcionário</CardTitle>
          <CardDescription>Carregando dados...</CardDescription>
        </CardHeader>
        <CardContent className="flex-1 pb-0">
          <div className="flex items-center justify-center h-[300px]">
            <p className="text-muted-foreground">Carregando gráfico...</p>
          </div>
        </CardContent>
      </Card>
    )
  }

  if (isError || !chartData.length) {
    return (
      <Card className="flex flex-col">
        <CardHeader className="items-center pb-0">
          <CardTitle>Agendamentos por Funcionário</CardTitle>
          <CardDescription>
            {isError ? "Erro ao carregar dados" : "Nada registrado no período"}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex-1 pb-0">
          <div className="flex items-center justify-center h-[300px]">
            <p className="text-muted-foreground">
              {isError
                ? "Não foi possível carregar o gráfico"
                : "Nenhum dado no período selecionado"}
            </p>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="flex flex-col">
      <CardHeader className="items-center pb-0">
        <CardTitle>Agendamentos por Funcionário</CardTitle>
        <CardDescription>
          Distribuição dos agendamentos por funcionário
        </CardDescription>
      </CardHeader>
      <CardContent className="flex-1 pb-0">
        <ChartContainer
          config={chartConfig}
          className="mx-auto aspect-square w-full max-w-[280px]"
        >
          <PieChart>
            <ChartTooltip
              cursor={false}
              content={<ChartTooltipContent hideLabel nameKey="employee" />}
            />
            <Pie data={chartData} dataKey="totalBookings" />
          </PieChart>
        </ChartContainer>
        <PieChartLegend
          data={chartData}
          config={chartConfig}
          nameKey="employee"
        />
      </CardContent>
    </Card>
  )
}
