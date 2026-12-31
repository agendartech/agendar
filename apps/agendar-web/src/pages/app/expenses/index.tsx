import { createFileRoute, Link, Navigate } from "@tanstack/react-router"
import { addMonths, endOfMonth, format, startOfMonth } from "date-fns"
import { ptBR } from "date-fns/locale"
import { ChevronLeft, ChevronRight, Loader2, Plus } from "lucide-react"
import { useState } from "react"
import { ExpenseGroup } from "@/components/expense-group"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/hooks/use-auth"
import { useExpenses } from "@/hooks/use-expenses"
import type { Expense } from "@/http/expenses/expenses"
import { requirePartner } from "@/lib/route-guards"
import {
  formatIsoToDateBr,
  formatPriceFromCents,
  toISODateString,
} from "@/lib/utils"
import { ExpenseDialog } from "./-components/expense-dialog"

export const Route = createFileRoute("/app/expenses/")({
  beforeLoad: requirePartner,
  component: ExpensesPage,
})

function ExpensesPage() {
  // Aberta direto pela URL, a rota não espera o login carregar.
  const { role } = useAuth()
  if (role === "employee") return <Navigate to="/app" />
  return <Expenses />
}

/** Despesas do mês: o dono lança fixas e variáveis; o resto é calculado. */
function Expenses() {
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [editing, setEditing] = useState<Expense | "new" | null>(null)

  const params = {
    startDate: toISODateString(month),
    endDate: toISODateString(endOfMonth(month)),
  }
  const { data, isLoading, isError } = useExpenses(params)
  const monthLabel = format(month, "MMMM 'de' yyyy", { locale: ptBR })

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 p-4 md:p-6 lg:max-w-none">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Despesas</h1>
        <Button onClick={() => setEditing("new")}>
          <Plus /> Adicionar
        </Button>
      </div>

      <div className="flex items-center justify-between rounded-2xl border p-1">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Mês anterior"
          onClick={() => setMonth(current => addMonths(current, -1))}
        >
          <ChevronLeft />
        </Button>
        <span className="font-medium first-letter:uppercase">{monthLabel}</span>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Próximo mês"
          onClick={() => setMonth(current => addMonths(current, 1))}
        >
          <ChevronRight />
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center p-10">
          <Loader2 className="size-6 animate-spin" />
        </div>
      ) : isError || !data ? (
        <p className="text-muted-foreground">
          Não foi possível carregar as despesas
        </p>
      ) : (
        <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
          <div className="space-y-1 rounded-2xl bg-muted p-4 lg:col-span-full">
            <p className="text-sm text-muted-foreground">
              Total de despesas do mês
            </p>
            <p className="text-3xl font-semibold tabular-nums">
              {formatPriceFromCents(String(data.total))}
            </p>
            <Link
              to="/app/dashboard"
              search={params}
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Ver o lucro nos relatórios
            </Link>
          </div>

          <ExpenseGroup
            title="Fixas"
            hint="Repetem todo mês. Toque para editar."
            total={data.fixedTotal}
            items={data.fixed}
            empty="Lance aqui aluguel, água, luz, internet..."
            onSelect={setEditing}
          />
          <ExpenseGroup
            title="Variáveis"
            hint="Só deste mês. Toque para editar."
            total={data.variableTotal}
            items={data.variable}
            empty="Lance aqui manutenção, material de uso, impostos..."
            detail={item => formatIsoToDateBr(item.startsOn)}
            onSelect={setEditing}
          />
          <ExpenseGroup
            title="Comissões"
            hint="Automático, dos atendimentos concluídos"
            total={data.commissionTotal}
            items={data.commissions}
            empty="Nenhuma comissão neste mês"
          />
          <ExpenseGroup
            title="Folha de pagamento"
            hint="Automático, do salário de cada profissional"
            total={data.payrollTotal}
            items={data.payroll}
            empty={
              <>
                Nenhum salário neste mês. Informe em{" "}
                <Link to="/app/employees" className="underline">
                  Profissionais
                </Link>
                .
              </>
            }
          />
        </div>
      )}

      {editing && (
        <ExpenseDialog
          expense={editing === "new" ? undefined : editing}
          month={month}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}
