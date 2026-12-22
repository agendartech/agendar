import { useMutation, useQueryClient } from "@tanstack/react-query"
import { endOfMonth, format, isSameMonth } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Loader2 } from "lucide-react"
import { type FormEvent, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MaskInput } from "@/components/ui/mask-input"
import {
  createExpense,
  deleteExpense,
  type Expense,
  type ExpenseKind,
  updateExpense,
} from "@/http/expenses/expenses"
import { queryKeys } from "@/lib/query-keys"
import {
  convertCentsToUnmasked,
  convertUnmaskedToCents,
  toISODateString,
} from "@/lib/utils"

const SUGGESTIONS: Record<ExpenseKind, string[]> = {
  fixed: ["Aluguel", "Água", "Luz", "Internet", "Telefone", "Contador"],
  variable: ["Manutenção", "Material de uso", "Impostos", "Propaganda"],
}

/** Cria ou edita uma despesa no mês que está aberto na tela. */
export function ExpenseDialog({
  expense,
  month,
  onClose,
}: {
  expense?: Expense
  /** Dia 1 do mês aberto. */
  month: Date
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const monthDay = toISODateString(month)
  const monthLabel = format(month, "MMMM", { locale: ptBR })

  const [kind, setKind] = useState<ExpenseKind>(expense?.kind ?? "fixed")
  const [name, setName] = useState(expense?.name ?? "")
  const [amount, setAmount] = useState(
    expense ? convertCentsToUnmasked(String(expense.amount)) : ""
  )
  const [date, setDate] = useState(
    expense?.kind === "variable"
      ? expense.startsOn
      : isSameMonth(month, new Date())
        ? toISODateString(new Date())
        : monthDay
  )
  const [scope, setScope] = useState<"month" | "onward">("onward")
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  const amountCents = convertUnmaskedToCents(amount)
  const amountChanged =
    !!expense && Number(amountCents) !== Number(expense.amount)

  function done(message: string) {
    queryClient.invalidateQueries({ queryKey: queryKeys.expenses })
    toast.success(message)
    onClose()
  }

  // Erros caem no toast global do QueryClient.
  const save = useMutation({
    mutationFn: () => {
      const input = {
        name: name.trim(),
        amount: amountCents,
        date: kind === "fixed" ? monthDay : date,
      }
      return expense
        ? updateExpense({ id: expense.id, scope, ...input })
        : createExpense({ kind, ...input })
    },
    onSuccess: () =>
      done(
        expense
          ? "Despesa atualizada com sucesso!"
          : "Despesa lançada com sucesso!"
      ),
  })
  const remove = useMutation({
    mutationFn: deleteExpense,
    onSuccess: (_data, { from }) =>
      done(from ? "Despesa encerrada!" : "Despesa excluída com sucesso!"),
  })
  const isPending = save.isPending || remove.isPending

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      toast.error("Informe o nome da despesa")
      return
    }
    if (Number(amountCents) <= 0) {
      toast.error("Informe o valor da despesa")
      return
    }
    if (kind === "variable" && !date) {
      toast.error("Informe o dia da despesa")
      return
    }
    save.mutate()
  }

  if (expense && confirmingDelete) {
    // Fixa que já valia antes deste mês pode parar sem apagar o passado.
    const hasPast = expense.kind === "fixed" && expense.startsOn < monthDay
    return (
      <Dialog open onOpenChange={open => !open && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir "{expense.name}"?</DialogTitle>
            <DialogDescription>
              {hasPast
                ? `Você pode parar de repetir a partir de ${monthLabel} e manter os meses anteriores, ou apagar de todos os meses.`
                : expense.kind === "fixed"
                  ? "Ela sai deste mês e dos próximos."
                  : "Ela sai das despesas e dos relatórios."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            {hasPast && (
              <Button
                disabled={isPending}
                onClick={() =>
                  remove.mutate({ id: expense.id, from: monthDay })
                }
              >
                Parar a partir de {monthLabel}
              </Button>
            )}
            <Button
              variant="destructive"
              disabled={isPending}
              onClick={() => remove.mutate({ id: expense.id })}
            >
              {hasPast ? "Apagar de todos os meses" : "Excluir"}
            </Button>
            <Button
              variant="outline"
              disabled={isPending}
              onClick={() => setConfirmingDelete(false)}
            >
              Voltar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {expense ? "Editar despesa" : "Adicionar despesa"}
          </DialogTitle>
          <DialogDescription>
            {kind === "fixed"
              ? expense
                ? "Despesa fixa: repete todo mês."
                : `Repete todo mês, a partir de ${monthLabel}.`
              : "Vale só no dia informado."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!expense && (
            <div className="grid grid-cols-2 gap-2">
              <Choice
                selected={kind === "fixed"}
                onClick={() => setKind("fixed")}
              >
                Fixa
              </Choice>
              <Choice
                selected={kind === "variable"}
                onClick={() => setKind("variable")}
              >
                Variável
              </Choice>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="expense-name">Nome</Label>
            <Input
              id="expense-name"
              maxLength={100}
              value={name}
              onChange={event => setName(event.target.value)}
            />
            {!expense && (
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS[kind].map(suggestion => (
                  <Button
                    key={suggestion}
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="rounded-full"
                    onClick={() => setName(suggestion)}
                  >
                    {suggestion}
                  </Button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="expense-amount">
              {kind === "fixed" ? "Valor por mês" : "Valor"}
            </Label>
            <MaskInput
              id="expense-amount"
              mask="currency"
              currency="BRL"
              locale="pt-BR"
              inputMode="decimal"
              value={amount}
              onValueChange={(_masked, unmasked) => setAmount(unmasked)}
            />
          </div>

          {kind === "variable" && (
            <div className="space-y-2">
              <Label htmlFor="expense-date">Dia da despesa</Label>
              <Input
                id="expense-date"
                type="date"
                // Na criação, fica no mês aberto para aparecer na lista.
                min={expense ? undefined : monthDay}
                max={expense ? undefined : toISODateString(endOfMonth(month))}
                value={date}
                onChange={event => setDate(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Não lance a compra de produtos para revenda: o custo deles já é
                descontado quando são vendidos.
              </p>
            </div>
          )}

          {expense?.kind === "fixed" && amountChanged && (
            <div className="space-y-2">
              <Label>O novo valor vale</Label>
              <div className="grid grid-cols-2 gap-2">
                <Choice
                  selected={scope === "onward"}
                  onClick={() => setScope("onward")}
                >
                  De {monthLabel} em diante
                </Choice>
                <Choice
                  selected={scope === "month"}
                  onClick={() => setScope("month")}
                >
                  Só em {monthLabel}
                </Choice>
              </div>
            </div>
          )}

          <div className="flex gap-2">
            {expense && (
              <Button
                type="button"
                variant="outline"
                className="flex-1 text-red-600"
                disabled={isPending}
                onClick={() => setConfirmingDelete(true)}
              >
                Excluir
              </Button>
            )}
            <Button type="submit" className="flex-1" disabled={isPending}>
              Salvar
              {save.isPending && <Loader2 className="animate-spin" />}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function Choice({
  selected,
  onClick,
  children,
}: {
  selected: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button
      type="button"
      variant={selected ? "default" : "outline"}
      aria-pressed={selected}
      className="h-auto min-h-10 whitespace-normal"
      onClick={onClick}
    >
      {children}
    </Button>
  )
}
