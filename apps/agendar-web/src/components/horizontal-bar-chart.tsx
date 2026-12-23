import { ChartCard, ChartCardMessage } from "@/components/chart-card"

interface HorizontalBarChartProps {
  title: string
  data: { label: string; value: number }[]
  isLoading: boolean
  isError: boolean
  formatValue: (value: number) => string
}

/** Uma barra deitada por item, com o valor escrito, como no aplicativo. */
export function HorizontalBarChart({
  title,
  data,
  isLoading,
  isError,
  formatValue,
}: HorizontalBarChartProps) {
  if (isLoading || isError || !data.length) {
    return (
      <ChartCardMessage title={title} isLoading={isLoading} isError={isError} />
    )
  }

  const max = Math.max(...data.map(item => item.value))

  return (
    <ChartCard title={title}>
      <ul className="max-h-[400px] space-y-4 overflow-y-auto">
        {data.map((item, index) => (
          <li key={`${index}-${item.label}`}>
            <div className="mb-1 flex items-center justify-between gap-2 text-sm">
              <span className="truncate">{item.label}</span>
              <span className="shrink-0 font-semibold">
                {formatValue(item.value)}
              </span>
            </div>
            <div className="h-8 overflow-hidden rounded-lg bg-muted">
              {item.value > 0 && (
                <div
                  className="h-full rounded-lg bg-[#3B82F6]"
                  style={{ width: `${Math.max((item.value / max) * 100, 5)}%` }}
                />
              )}
            </div>
          </li>
        ))}
      </ul>
    </ChartCard>
  )
}
