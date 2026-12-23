import { Loader2 } from "lucide-react"
import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** Cartão dos gráficos, no mesmo modelo do aplicativo. */
export function ChartCard({
  title,
  action,
  className,
  children,
}: {
  title: string
  /** Ao lado do título (ex.: filtro). */
  action?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section
      className={cn(
        "min-w-0 rounded-xl border bg-card p-4 text-card-foreground",
        className
      )}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/** O cartão enquanto carrega, com erro ou sem dados. */
export function ChartCardMessage({
  title,
  isLoading,
  isError,
}: {
  title: string
  isLoading: boolean
  isError: boolean
}) {
  return (
    <ChartCard title={title}>
      <div className="flex min-h-40 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
        {isLoading ? (
          <>
            <Loader2 className="size-6 animate-spin" />
            Carregando...
          </>
        ) : isError ? (
          "Não foi possível carregar o gráfico"
        ) : (
          "Nenhum dado no período selecionado"
        )}
      </div>
    </ChartCard>
  )
}
