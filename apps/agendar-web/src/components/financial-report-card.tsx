import type { ReactNode } from "react"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { useExpenses } from "@/hooks/use-expenses"
import type { ExpensesParams } from "@/http/expenses/expenses"
import { cn, formatPriceFromCents } from "@/lib/utils"

const money = (cents: number) => formatPriceFromCents(String(cents))

/** Receitas e despesas do período, separadas, e o lucro que sobra. */
export function FinancialReportCard({ params }: { params: ExpensesParams }) {
  const { data, isLoading, isError } = useExpenses(params)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Relatório financeiro</CardTitle>
        <CardDescription>No período selecionado</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando...</p>
        ) : isError || !data ? (
          <p className="text-sm text-muted-foreground">
            Não foi possível carregar o relatório
          </p>
        ) : (
          <div className="space-y-5 text-sm md:text-base">
            <div className="grid gap-5 md:grid-cols-2 md:gap-10">
              <Section
                title="Receitas"
                total={data.revenue}
                totalLabel="Total de receitas"
                className="text-green-600"
              >
                <Line label="Serviços" cents={data.revenueBySource.services} />
                <Line label="Produtos" cents={data.revenueBySource.products} />
                {data.revenueBySource.subscriptions > 0 && (
                  <Line
                    label="Assinaturas"
                    cents={data.revenueBySource.subscriptions}
                  />
                )}
                {data.revenueBySource.packages > 0 && (
                  <Line label="Pacotes" cents={data.revenueBySource.packages} />
                )}
              </Section>
              <Section
                title="Despesas"
                total={data.total + data.productCost}
                totalLabel="Total de despesas"
                className="text-red-600"
              >
                <Line label="Comissões" cents={data.commissionTotal} />
                <Line label="Folha de pagamento" cents={data.payrollTotal} />
                <Line label="Despesas fixas" cents={data.fixedTotal} />
                <Line label="Despesas variáveis" cents={data.variableTotal} />
                <Line
                  label="Custo dos produtos vendidos"
                  cents={data.productCost}
                />
              </Section>
            </div>
            <div className="flex items-baseline justify-between gap-3 rounded-lg bg-muted p-3">
              <span className="font-semibold">
                {data.profit < 0 ? "Prejuízo" : "Lucro"}
              </span>
              <span
                className={cn(
                  "text-xl font-semibold tabular-nums md:text-2xl",
                  data.profit < 0 ? "text-red-600" : "text-green-600"
                )}
              >
                {money(data.profit)}
              </span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function Section({
  title,
  total,
  totalLabel,
  className,
  children,
}: {
  title: string
  total: number
  totalLabel: string
  /** Cor do título e do total. */
  className: string
  children: ReactNode
}) {
  return (
    <section className="flex flex-col">
      <h3 className={cn("mb-2 font-semibold", className)}>{title}</h3>
      <dl className="flex flex-1 flex-col gap-2">
        {children}
        <div className="mt-auto flex items-baseline justify-between gap-3 border-t pt-2 font-semibold">
          <dt>{totalLabel}</dt>
          <dd className={cn("whitespace-nowrap tabular-nums", className)}>
            {money(total)}
          </dd>
        </div>
      </dl>
    </section>
  )
}

function Line({ label, cents }: { label: string; cents: number }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="whitespace-nowrap tabular-nums">{money(cents)}</dd>
    </div>
  )
}
