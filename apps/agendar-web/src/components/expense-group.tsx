import type { ReactNode } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { NamedAmount } from "@/http/expenses/expenses"
import { formatPriceFromCents } from "@/lib/utils"

const money = (cents: number) => formatPriceFromCents(String(cents))

/** Um grupo de despesas (fixas, folha...) com o total no topo. */
export function ExpenseGroup<T extends NamedAmount>({
  title,
  hint,
  total,
  items,
  empty,
  detail,
  onSelect,
}: {
  title: string
  hint: string
  total: number
  items: T[]
  empty: ReactNode
  /** Texto pequeno embaixo do nome. */
  detail?: (item: T) => string | undefined
  /** Com ele, tocar na linha abre a edição. */
  onSelect?: (item: T) => void
}) {
  return (
    <Card className="gap-3">
      <CardHeader className="gap-1">
        <div className="flex items-baseline justify-between gap-3">
          <CardTitle>{title}</CardTitle>
          <span className="whitespace-nowrap font-semibold tabular-nums">
            {money(total)}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ul className="divide-y">
            {items.map((item, index) => {
              const content = (
                <>
                  <span className="min-w-0">
                    <span className="block truncate">{item.name}</span>
                    {detail?.(item) && (
                      <span className="block text-xs text-muted-foreground">
                        {detail(item)}
                      </span>
                    )}
                  </span>
                  <span className="whitespace-nowrap tabular-nums">
                    {money(item.amount)}
                  </span>
                </>
              )
              return (
                <li key={index}>
                  {onSelect ? (
                    <button
                      type="button"
                      className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-left hover:bg-muted/50"
                      onClick={() => onSelect(item)}
                    >
                      {content}
                    </button>
                  ) : (
                    <div className="flex min-h-10 items-center justify-between gap-3 py-2">
                      {content}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
