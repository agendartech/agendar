import type { AdminStateSummary } from "@/http/admin/get-overview"
import { cn } from "@/lib/utils"

// Mapa do Brasil em blocos: cada estado é um quadrado na posição aproximada
// do mapa real (linha, coluna). Fica legível no celular e não depende de
// arquivo de mapa.
const TILES: Record<string, [number, number]> = {
  RR: [0, 2],
  AP: [0, 4],
  AM: [1, 1],
  PA: [1, 3],
  MA: [1, 5],
  CE: [1, 6],
  RN: [1, 7],
  AC: [2, 0],
  RO: [2, 1],
  MT: [2, 2],
  TO: [2, 4],
  PI: [2, 5],
  PE: [2, 6],
  PB: [2, 7],
  GO: [3, 3],
  DF: [3, 4],
  BA: [3, 5],
  SE: [3, 6],
  AL: [3, 7],
  MS: [4, 2],
  SP: [4, 3],
  MG: [4, 4],
  ES: [4, 5],
  PR: [5, 3],
  RJ: [5, 4],
  SC: [6, 3],
  RS: [7, 2],
}

const REGIONS = ["Norte", "Nordeste", "Centro-Oeste", "Sudeste", "Sul"]

export type MapMetric = "customers" | "establishments"

export function BrazilTileMap({
  states,
  metric,
  selected,
  onSelect,
}: {
  states: AdminStateSummary[]
  metric: MapMetric
  selected: string | null
  onSelect: (uf: string | null) => void
}) {
  const max = Math.max(1, ...states.map(s => s[metric]))
  const total = states.reduce((sum, s) => sum + s[metric], 0)
  const regions = REGIONS.map(region => ({
    region,
    value: states
      .filter(s => s.region === region)
      .reduce((sum, s) => sum + s[metric], 0),
  }))

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_220px]">
      <div
        className="mx-auto grid w-full max-w-md gap-1"
        style={{ gridTemplateColumns: "repeat(8, minmax(0, 1fr))" }}
      >
        {states.map(state => {
          const [row, col] = TILES[state.uf] ?? [0, 0]
          const value = state[metric]
          const share = value / max
          const isSelected = selected === state.uf
          return (
            <button
              key={state.uf}
              type="button"
              title={`${state.name}: ${value}`}
              onClick={() => onSelect(isSelected ? null : state.uf)}
              style={{
                gridRow: row + 1,
                gridColumn: col + 1,
                backgroundColor:
                  value > 0
                    ? `color-mix(in oklch, var(--primary) ${Math.round(
                        20 + share * 80
                      )}%, white)`
                    : undefined,
              }}
              className={cn(
                "flex aspect-square flex-col items-center justify-center rounded-md border text-[10px] leading-tight transition sm:text-xs",
                value > 0
                  ? share > 0.5
                    ? "text-primary-foreground"
                    : "text-foreground"
                  : "bg-muted/40 text-muted-foreground",
                isSelected && "ring-2 ring-offset-2 ring-primary"
              )}
            >
              <span className="font-semibold">{state.uf}</span>
              <span>{value}</span>
            </button>
          )
        })}
      </div>

      <div className="space-y-3">
        <p className="text-sm font-medium">Por região</p>
        {regions.map(({ region, value }) => (
          <div key={region} className="space-y-1">
            <div className="flex justify-between text-sm">
              <span>{region}</span>
              <span className="font-medium">
                {value}
                <span className="ml-1 text-xs text-muted-foreground">
                  {total ? Math.round((value / total) * 100) : 0}%
                </span>
              </span>
            </div>
            <div className="h-2 rounded-full bg-muted">
              <div
                className="h-2 rounded-full bg-primary"
                style={{ width: `${total ? (value / total) * 100 : 0}%` }}
              />
            </div>
          </div>
        ))}
        <p className="text-xs text-muted-foreground">
          Toque num estado para filtrar.
        </p>
      </div>
    </div>
  )
}
