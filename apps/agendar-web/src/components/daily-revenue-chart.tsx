import { format, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { useMemo, useState } from "react"
import { ChartCard, ChartCardMessage } from "@/components/chart-card"
import { ColumnChart } from "@/components/column-chart"
import { Button } from "@/components/ui/button"
import { useDailyRevenue } from "@/hooks/use-daily-revenue"
import type { GetDailyRevenueParams } from "@/http/reports/get-daily-revenue"
import { formatPrice } from "@/lib/utils"

const TITLE = "Receita Diária"

// parseISO lê o dia no fuso do aparelho; new Date("2026-12-01") lê em UTC e,
// no Brasil, mostra o dia anterior.
const formatDay = (day: string, pattern: string) =>
  format(parseISO(day), pattern, { locale: ptBR })

interface DailyRevenueChartProps {
  params: GetDailyRevenueParams
}

export function DailyRevenueChart({ params }: DailyRevenueChartProps) {
  const { data, isLoading, isError } = useDailyRevenue(params)

  const chartData = useMemo(() => {
    const allItems = data?.items ?? []
    // Começa no primeiro dia com receita: a loja nova que abre no fim do mês
    // vê logo a sua barra, sem rolar por dias vazios.
    const firstDay = allItems.findIndex(item => item.value > 0)
    const items = firstDay >= 0 ? allItems.slice(firstDay) : []
    const manyMonths =
      items.length > 0 &&
      items[0].date.slice(0, 7) !== items[items.length - 1].date.slice(0, 7)
    return items.map(item => {
      const value = item.value / 100
      // "dd/MM" não cabe na coluna estreita de períodos longos. Neles, o dia
      // 1 mostra o mês.
      const pattern =
        items.length <= 15
          ? "dd/MM"
          : manyMonths && item.date.endsWith("-01")
            ? "MMM"
            : "dd"
      return {
        key: item.date,
        value,
        label: formatDay(item.date, pattern),
        description: `${formatDay(item.date, "dd 'de' MMMM")}: ${formatPrice(value)}`,
      }
    })
  }, [data])

  // Dia tocado no gráfico. Se o período mudar e ele sair, volta para a dica.
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const selectedIndex = chartData.findIndex(item => item.key === selectedDay)
  const selected = selectedIndex >= 0 ? chartData[selectedIndex] : null

  if (isLoading || isError || !chartData.length) {
    return (
      <ChartCardMessage title={TITLE} isLoading={isLoading} isError={isError} />
    )
  }

  return (
    <ChartCard title={TITLE}>
      <div className="mb-2 flex min-h-16 items-center">
        {selected ? (
          <div className="flex w-full items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 p-2 sm:max-w-xs dark:border-red-900 dark:bg-red-950/40">
            <div aria-live="polite">
              <p className="text-xs text-muted-foreground">
                Receita de {formatDay(selected.key, "dd 'de' MMMM")}
              </p>
              <p className="text-lg font-bold text-red-600 dark:text-red-400">
                {formatPrice(selected.value)}
              </p>
            </div>
            {/* Em período longo as colunas são estreitas para acertar o dia
                no toque: as setas ajustam. */}
            <div className="flex shrink-0">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Dia anterior"
                disabled={selectedIndex === 0}
                onClick={() => setSelectedDay(chartData[selectedIndex - 1].key)}
              >
                <ChevronLeft />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Próximo dia"
                disabled={selectedIndex === chartData.length - 1}
                onClick={() => setSelectedDay(chartData[selectedIndex + 1].key)}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Toque em uma barra para ver a receita do dia
          </p>
        )}
      </div>
      <ColumnChart
        data={chartData}
        color="#EF4444"
        selectedKey={selected?.key}
        onSelect={setSelectedDay}
        showValues
        decimals={1}
      />
    </ChartCard>
  )
}
