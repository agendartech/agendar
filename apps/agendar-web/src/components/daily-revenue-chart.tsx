import { format, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"
import { ChevronLeft, ChevronRight } from "lucide-react"
import * as React from "react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  XAxis,
} from "recharts"

import { Button } from "@/components/ui/button"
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
import { useDailyRevenue } from "@/hooks/use-daily-revenue"
import type { GetDailyRevenueParams } from "@/http/reports/get-daily-revenue"
import { formatPrice } from "@/lib/utils"

const chartConfig = {
  revenue: {
    label: "Receita",
    color: "hsl(var(--chart-1))",
  },
} satisfies ChartConfig

// parseISO lê o dia no fuso do aparelho; new Date("2026-12-01") lê em UTC e,
// no Brasil, mostra o dia anterior.
const formatDay = (day: string, pattern: string) =>
  format(parseISO(day), pattern, { locale: ptBR })

interface DailyRevenueChartProps {
  params: GetDailyRevenueParams
}

export function DailyRevenueChart({ params }: DailyRevenueChartProps) {
  const { data, isLoading, isError } = useDailyRevenue(params)

  const chartData = React.useMemo(() => {
    if (!data?.items) return []
    return data.items.map(item => ({
      date: item.date,
      value: item.value / 100,
    }))
  }, [data])

  // Dia tocado no gráfico. Se o período mudar e ele sair, volta para a dica.
  const [selectedDay, setSelectedDay] = React.useState<string | null>(null)
  const selectedIndex = chartData.findIndex(item => item.date === selectedDay)
  const selected = selectedIndex >= 0 ? chartData[selectedIndex] : null

  if (isLoading) {
    return (
      <Card className="py-0">
        <CardHeader className="flex flex-col items-stretch border-b !p-0">
          <div className="flex flex-1 flex-col justify-center gap-1 px-6 pt-4 pb-3">
            <CardTitle>Receita Diária</CardTitle>
            <CardDescription>Carregando dados...</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="px-2 sm:p-6">
          <div className="flex items-center justify-center h-[250px]">
            <p className="text-muted-foreground">Carregando gráfico...</p>
          </div>
        </CardContent>
      </Card>
    )
  }

  if (isError || !chartData.length) {
    return (
      <Card className="py-0">
        <CardHeader className="flex flex-col items-stretch border-b !p-0">
          <div className="flex flex-1 flex-col justify-center gap-1 px-6 pt-4 pb-3">
            <CardTitle>Receita Diária</CardTitle>
            <CardDescription>Erro ao carregar dados</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="px-2 sm:p-6">
          <div className="flex items-center justify-center h-[250px]">
            <p className="text-muted-foreground">
              Não foi possível carregar o gráfico
            </p>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="py-0">
      <CardHeader className="flex flex-col items-stretch border-b !p-0 sm:flex-row">
        <div className="flex flex-1 flex-col justify-center gap-1 px-6 pt-4 pb-3 sm:!py-6">
          <CardTitle>Receita Diária</CardTitle>
          <CardDescription>
            Mostrando receita do período selecionado
          </CardDescription>
        </div>
        <div className="flex min-h-20 items-center justify-between gap-2 border-t px-6 py-3 sm:w-80 sm:border-t-0 sm:border-l">
          {selected ? (
            <>
              <div className="flex flex-col gap-1" aria-live="polite">
                <span className="text-muted-foreground text-xs">
                  Receita de {formatDay(selected.date, "dd 'de' MMMM")}
                </span>
                <span className="text-lg leading-none font-bold sm:text-3xl">
                  {formatPrice(selected.value)}
                </span>
              </div>
              {/* Em período longo as barras são finas demais para acertar o
                  dia no toque: as setas ajustam. */}
              <div className="flex shrink-0">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Dia anterior"
                  disabled={selectedIndex === 0}
                  onClick={() =>
                    setSelectedDay(chartData[selectedIndex - 1].date)
                  }
                >
                  <ChevronLeft />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Próximo dia"
                  disabled={selectedIndex === chartData.length - 1}
                  onClick={() =>
                    setSelectedDay(chartData[selectedIndex + 1].date)
                  }
                >
                  <ChevronRight />
                </Button>
              </div>
            </>
          ) : (
            <p className="text-muted-foreground text-sm">
              Toque em uma barra para ver a receita do dia
            </p>
          )}
        </div>
      </CardHeader>
      <CardContent className="px-2 sm:p-6">
        <ChartContainer
          config={chartConfig}
          className="aspect-auto h-[250px] w-full"
        >
          <BarChart
            // Com a camada de teclado ligada, o clique também destacaria o 1º dia.
            accessibilityLayer={false}
            data={chartData}
            className="cursor-pointer"
            // Vale a coluna inteira do dia, não só a barra.
            onClick={state => {
              if (state?.activeLabel) setSelectedDay(state.activeLabel)
            }}
            margin={{
              left: 12,
              right: 12,
            }}
          >
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={32}
              tickFormatter={value => formatDay(value, "dd 'de' MMM")}
            />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  // No toque, o valor já aparece no topo do cartão.
                  className="hidden w-[180px] [@media(hover:hover)]:grid"
                  nameKey="revenue"
                  labelFormatter={value =>
                    formatDay(value, "dd 'de' MMMM 'de' yyyy")
                  }
                  formatter={value => {
                    return formatPrice(value as number)
                  }}
                />
              }
            />
            {/* Marca o dia mesmo quando ele não teve receita. */}
            {selected && (
              <ReferenceLine
                x={selected.date}
                stroke="var(--chart-1)"
                strokeDasharray="3 3"
              />
            )}
            <Bar dataKey="value" fill="var(--chart-1)" radius={[4, 4, 0, 0]}>
              {chartData.map(item => (
                <Cell
                  key={item.date}
                  fillOpacity={!selected || item === selected ? 1 : 0.3}
                />
              ))}
            </Bar>
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  )
}
