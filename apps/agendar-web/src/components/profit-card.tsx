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

/** Conta do período: receita, cada desconto e o lucro que sobra. */
export function ProfitCard({ params }: { params: ExpensesParams }) {
  const { data, isLoading, isError } = useExpenses(params)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Lucro depois das despesas</CardTitle>
        <CardDescription>No período selecionado</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando...</p>
        ) : isError || !data ? (
          <p className="text-sm text-muted-foreground">
            Não foi possível carregar as despesas
          </p>
        ) : (
          <dl className="space-y-2 text-sm md:text-base">
            <Line label="Receita total" value={money(data.revenue)} />
            <Line
              label="Custo dos produtos vendidos"
              value={`- ${money(data.productCost)}`}
            />
            <Line
              label="Comissões"
              value={`- ${money(data.commissionTotal)}`}
            />
            <Line
              label="Folha de pagamento"
              value={`- ${money(data.payrollTotal)}`}
            />
            <Line
              label="Despesas fixas"
              value={`- ${money(data.fixedTotal)}`}
            />
            <Line
              label="Despesas variáveis"
              value={`- ${money(data.variableTotal)}`}
            />
            <div className="flex items-baseline justify-between gap-3 border-t pt-3">
              <dt className="font-semibold">
                {data.profit < 0 ? "Prejuízo" : "Lucro"}
              </dt>
              <dd
                className={cn(
                  "text-xl font-semibold tabular-nums md:text-2xl",
                  data.profit < 0 ? "text-red-600" : "text-green-600"
                )}
              >
                {money(data.profit)}
              </dd>
            </div>
          </dl>
        )}
      </CardContent>
    </Card>
  )
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  )
}
