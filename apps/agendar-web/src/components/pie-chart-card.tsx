import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts"
import { ChartCard, ChartCardMessage } from "@/components/chart-card"

// Mesma sequência do aplicativo (pie-chart-card.tsx do agendar-mobile). A
// última é o preto de lá, que no tema escuro vira claro.
const CHART_COLORS = [
  "#3B82F6",
  "#8B5CF6",
  "#EC4899",
  "#F59E0B",
  "#10B981",
  "#6366F1",
  "var(--foreground)",
]

interface PieChartCardProps {
  title: string
  data: { label: string; value: number }[]
  isLoading: boolean
  isError: boolean
  formatValue?: (value: number) => string
}

/** Rosca com o total no centro e, embaixo, o valor e a parte de cada item. */
export function PieChartCard({
  title,
  data,
  isLoading,
  isError,
  formatValue = String,
}: PieChartCardProps) {
  if (isLoading || isError || !data.length) {
    return (
      <ChartCardMessage title={title} isLoading={isLoading} isError={isError} />
    )
  }

  const items = data.map((item, index) => ({
    ...item,
    // Dois itens podem ter o mesmo nome: a chave é a posição.
    key: `${index}-${item.label}`,
    color: CHART_COLORS[index % CHART_COLORS.length],
  }))
  const total = data.reduce((sum, item) => sum + item.value, 0)

  return (
    <ChartCard title={title}>
      <div className="relative mx-auto mb-4 size-40">
        <ResponsiveContainer>
          <PieChart accessibilityLayer={false}>
            <Pie
              data={items}
              dataKey="value"
              nameKey="label"
              innerRadius={50}
              outerRadius={80}
              startAngle={90}
              endAngle={-270}
              stroke="none"
              isAnimationActive={false}
            >
              {items.map(item => (
                <Cell key={item.key} fill={item.color} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xs text-muted-foreground">Total</span>
          <span
            className={
              formatValue(total).length > 10
                ? "text-sm font-bold"
                : "text-lg font-bold"
            }
          >
            {formatValue(total)}
          </span>
        </div>
      </div>
      <ul>
        {items.map(item => (
          <li
            key={item.key}
            className="flex items-center justify-between gap-2 border-b py-2 last:border-b-0"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                className="size-3 shrink-0 rounded-full"
                style={{ backgroundColor: item.color }}
              />
              <span className="truncate text-sm">{item.label}</span>
            </span>
            <span className="flex shrink-0 flex-col items-end">
              <span className="text-sm font-semibold">
                {formatValue(item.value)}
              </span>
              <span className="text-xs text-muted-foreground">
                {(total > 0 ? (item.value / total) * 100 : 0)
                  .toFixed(1)
                  .replace(".", ",")}
                %
              </span>
            </span>
          </li>
        ))}
      </ul>
    </ChartCard>
  )
}
