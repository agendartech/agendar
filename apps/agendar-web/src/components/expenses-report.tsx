import { Link } from "@tanstack/react-router"
import { ExpenseGroup } from "@/components/expense-group"
import { FinancialReportCard } from "@/components/financial-report-card"
import { Button } from "@/components/ui/button"
import { useExpenses } from "@/hooks/use-expenses"
import type { ExpensesParams } from "@/http/expenses/expenses"
import { formatIsoToDateBr } from "@/lib/utils"

/** Aba "Despesas" dos relatórios: o que saiu no período e o lucro. */
export function ExpensesReport({ params }: { params: ExpensesParams }) {
  const { data } = useExpenses(params)

  return (
    <div className="space-y-4 md:space-y-6">
      <FinancialReportCard params={params} />
      {data && (
        <div className="grid items-start gap-4 md:grid-cols-2 md:gap-6">
          <ExpenseGroup
            title="Despesas fixas"
            hint="Mês incompleto entra na proporção dos dias"
            total={data.fixedTotal}
            items={data.fixed}
            empty="Nenhuma despesa fixa no período"
          />
          <ExpenseGroup
            title="Despesas variáveis"
            hint="Pelo dia da despesa"
            total={data.variableTotal}
            items={data.variable}
            empty="Nenhuma despesa variável no período"
            detail={item => formatIsoToDateBr(item.startsOn)}
          />
          <ExpenseGroup
            title="Comissões"
            hint="Dos atendimentos concluídos"
            total={data.commissionTotal}
            items={data.commissions}
            empty="Nenhuma comissão no período"
          />
          <ExpenseGroup
            title="Folha de pagamento"
            hint="Mês incompleto entra na proporção dos dias"
            total={data.payrollTotal}
            items={data.payroll}
            empty="Nenhum salário no período"
          />
        </div>
      )}
      <Button variant="outline" asChild>
        <Link to="/app/expenses">Lançar ou editar despesas</Link>
      </Button>
    </div>
  )
}
