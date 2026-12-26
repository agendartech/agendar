import { ChevronRight } from "lucide-react"
import { ChartCard, ChartCardMessage } from "@/components/chart-card"

interface HorizontalBarChartProps {
  title: string
  data: { label: string; value: number }[]
  isLoading: boolean
  isError: boolean
  formatValue: (value: number) => string
  /** Com ele, cada barra vira um botão. */
  onSelect?: (index: number) => void
}

/** Uma barra deitada por item, com o valor escrito, como no aplicativo. */
export function HorizontalBarChart({
  title,
  data,
  isLoading,
  isError,
  formatValue,
  onSelect,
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
        {data.map((item, index) => {
          const bar = (
            <>
              <span className="mb-1 flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{item.label}</span>
                <span className="flex shrink-0 items-center gap-1 font-semibold">
                  {formatValue(item.value)}
                  {onSelect && (
                    <ChevronRight className="size-4 text-muted-foreground" />
                  )}
                </span>
              </span>
              <span className="block h-8 overflow-hidden rounded-lg bg-muted">
                {item.value > 0 && (
                  <span
                    className="block h-full rounded-lg bg-[#3B82F6]"
                    style={{
                      width: `${Math.max((item.value / max) * 100, 5)}%`,
                    }}
                  />
                )}
              </span>
            </>
          )

          return (
            <li key={`${index}-${item.label}`}>
              {onSelect ? (
                <button
                  type="button"
                  className="block w-full cursor-pointer rounded-lg text-left outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  onClick={() => onSelect(index)}
                >
                  {bar}
                </button>
              ) : (
                bar
              )}
            </li>
          )
        })}
      </ul>
    </ChartCard>
  )
}
