import { useEffect, useRef } from "react"
import { cn } from "@/lib/utils"

const SECTIONS = 4
const HEIGHT = 220

/** Topo do eixo: 4 partes iguais com passo redondo (1, 2, 2,5 ou 5 × 10ⁿ). */
function niceStep(max: number, wholeNumbers: boolean) {
  if (max <= 0) return 1
  const raw = max / SECTIONS
  const power = 10 ** Math.floor(Math.log10(raw))
  const factor = [1, 2, 2.5, 5, 10].find(it => it * power >= raw) ?? 10
  const step = factor * power
  return wholeNumbers ? Math.ceil(step) : step
}

/** Dinheiro sempre com centavos ("650,00"); contagem sem ("12"). */
const formatNumber = (value: number, money: boolean) =>
  value.toLocaleString("pt-BR", {
    minimumFractionDigits: money ? 2 : 0,
    maximumFractionDigits: 2,
  })

export interface ColumnChartItem {
  key: string
  label: string
  value: number
  /** Lido pelo leitor de tela e mostrado ao parar o mouse na coluna. */
  description: string
}

interface ColumnChartProps {
  data: ColumnChartItem[]
  color: string
  /** Com `onSelect`, a coluna inteira é tocável. */
  selectedKey?: string | null
  onSelect?: (key: string) => void
  /** Escreve o valor em cima de cada barra. */
  showValues?: boolean
  /** Valores em reais. Sem isso, são contagens (números inteiros). */
  money?: boolean
}

/**
 * Barras em pé no modelo do aplicativo: eixo com 4 divisões e, em período
 * longo, barras de largura fixa com rolagem para o lado.
 */
export function ColumnChart({
  data,
  color,
  selectedKey,
  onSelect,
  showValues,
  money = false,
}: ColumnChartProps) {
  const formatValue = (value: number) => formatNumber(value, money)
  const step = niceStep(Math.max(0, ...data.map(item => item.value)), !money)
  const top = step * SECTIONS
  const ticks = Array.from({ length: SECTIONS + 1 }, (_, i) => top - i * step)
  const dense = data.length > 15
  // O maior valor escrito precisa caber na coluna sem encostar no vizinho.
  const longestValue = showValues
    ? Math.max(0, ...data.map(item => formatValue(item.value).length))
    : 0
  const minWidth = Math.max(dense || !onSelect ? 20 : 36, longestValue * 6 + 4)

  // As setas podem levar a um dia fora da parte visível.
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = scroller.current
    const column = box?.querySelector(`[data-key="${selectedKey}"]`)
    if (!box || !column) return
    // Só para o lado: scrollIntoView também moveria a página.
    const view = box.getBoundingClientRect()
    const item = column.getBoundingClientRect()
    if (item.left < view.left) box.scrollLeft -= view.left - item.left
    if (item.right > view.right) box.scrollLeft += item.right - view.right
  }, [selectedKey])

  return (
    <div className="flex gap-2 pt-4 text-[10px] text-muted-foreground">
      <div
        className="flex shrink-0 flex-col justify-between text-right tabular-nums"
        style={{ height: HEIGHT }}
        aria-hidden
      >
        {ticks.map(tick => (
          <span key={tick} className="-my-2 leading-4">
            {formatValue(tick)}
          </span>
        ))}
      </div>
      <div ref={scroller} className="-mt-4 min-w-0 flex-1 overflow-x-auto pt-4">
        <div
          className="relative flex min-w-full"
          style={{ width: "max-content" }}
        >
          <div
            className="pointer-events-none absolute inset-x-0 top-0 flex flex-col justify-between"
            style={{ height: HEIGHT }}
            aria-hidden
          >
            {ticks.map((tick, index) => (
              <span
                key={tick}
                className={cn(
                  "h-0 border-t",
                  index < SECTIONS && "border-dashed"
                )}
              />
            ))}
          </div>
          {data.map(item => {
            const faded = selectedKey && selectedKey !== item.key
            const content = (
              <>
                <span
                  className="flex w-full items-end justify-center"
                  style={{ height: HEIGHT }}
                >
                  <span
                    className={cn(
                      "relative",
                      dense ? "w-3" : "w-[60%] max-w-10"
                    )}
                    style={{ height: `${(item.value / top) * 100}%` }}
                  >
                    <span
                      className={cn(
                        "absolute inset-0 transition-opacity",
                        faded && "opacity-30"
                      )}
                      style={{ backgroundColor: color }}
                    />
                    {showValues && item.value > 0 && (
                      <span className="absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap font-semibold tabular-nums text-foreground">
                        {formatValue(item.value)}
                      </span>
                    )}
                  </span>
                </span>
                <span
                  className={cn(
                    "mt-1 block text-center",
                    selectedKey === item.key && "font-bold text-foreground"
                  )}
                >
                  {item.label}
                </span>
              </>
            )
            const className = "relative flex-1"
            return onSelect ? (
              <button
                key={item.key}
                type="button"
                data-key={item.key}
                title={item.description}
                aria-label={item.description}
                aria-pressed={selectedKey === item.key}
                style={{ minWidth }}
                className={cn(
                  className,
                  "cursor-pointer outline-none focus-visible:bg-muted",
                  "[@media(hover:hover)]:hover:bg-muted/60"
                )}
                onClick={() => onSelect(item.key)}
              >
                {content}
              </button>
            ) : (
              <div
                key={item.key}
                title={item.description}
                style={{ minWidth }}
                className={className}
              >
                {content}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
