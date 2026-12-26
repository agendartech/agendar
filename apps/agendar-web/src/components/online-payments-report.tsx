import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { format } from "date-fns"
import { Loader2 } from "lucide-react"
import React from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { MaskInput } from "@/components/ui/mask-input"
import {
  getOnlinePayments,
  type OnlinePayment,
  type OnlinePaymentsParams,
  refundOnlinePayment,
  retryOnlineRefund,
} from "@/http/online-payments/online-payments"
import { getErrorMessage } from "@/lib/error-message"
import {
  cn,
  convertCentsToUnmasked,
  convertUnmaskedToCents,
  formatPriceFromCents,
} from "@/lib/utils"

const KEY = ["online-payments", "history"]

const TYPES = [
  { value: "pix", label: "Pix" },
  { value: "credit_card", label: "Cartão de crédito" },
  { value: "debit_card", label: "Cartão de débito" },
  { value: "other", label: "Saldo Mercado Pago" },
] as const

type PaymentType = (typeof TYPES)[number]["value"]

const typeOf = (payment: OnlinePayment) => payment.paymentType ?? "other"
const typeLabel = (payment: OnlinePayment) =>
  TYPES.find(type => type.value === typeOf(payment))?.label
const money = (cents: number) => formatPriceFromCents(String(cents))
const sum = (
  payments: OnlinePayment[],
  value: (payment: OnlinePayment) => string
) => payments.reduce((total, payment) => total + Number(value(payment)), 0)

/**
 * Aba "Pagamentos online" dos relatórios: o que entrou pelo Mercado Pago no
 * período, por forma de pagamento, e as devoluções. Só o dono vê.
 */
export function OnlinePaymentsReport({
  params,
}: {
  params: OnlinePaymentsParams
}) {
  const [filter, setFilter] = React.useState<PaymentType | null>(null)
  const [refunding, setRefunding] = React.useState<OnlinePayment | null>(null)
  const queryClient = useQueryClient()
  const { data, isLoading, isError } = useQuery({
    queryKey: [...KEY, params],
    queryFn: () => getOnlinePayments(params),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: KEY })
  const retry = useMutation({
    mutationFn: retryOnlineRefund,
    onSuccess: () => toast.success("Devolução concluída"),
    onError: error => toast.error(getErrorMessage(error)),
    onSettled: refresh,
  })

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Carregando...</p>
  }
  if (isError || !data) {
    return (
      <p className="text-sm text-muted-foreground">
        Não foi possível carregar os pagamentos online
      </p>
    )
  }

  const { payments, openRefunds } = data
  // Pagar com o saldo do Mercado Pago é raro: só aparece quando acontece.
  const types = TYPES.filter(
    type =>
      type.value !== "other" || payments.some(item => typeOf(item) === "other")
  )
  const shown = payments.filter(item => !filter || typeOf(item) === filter)
  const fees = sum(payments, item =>
    item.netAmount ? String(Number(item.amount) - Number(item.netAmount)) : "0"
  )

  return (
    <div className="space-y-4 md:space-y-6">
      {openRefunds.length > 0 && (
        <Card className="border-destructive">
          <CardHeader>
            <CardTitle>Devoluções pendentes</CardTitle>
            <CardDescription>
              De qualquer período. Confira o saldo no Mercado Pago.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {openRefunds.map(payment => (
                <PaymentItem key={payment.id} payment={payment}>
                  {payment.refund && (
                    <p className="text-destructive">
                      Falta devolver{" "}
                      {formatPriceFromCents(payment.refund.amount)}
                      {payment.refund.error
                        ? `. ${payment.refund.error}.`
                        : "."}
                    </p>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={retry.isPending}
                    onClick={() => retry.mutate(payment.id)}
                  >
                    Tentar devolver de novo
                  </Button>
                </PaymentItem>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardDescription>Recebido online</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums">
            {money(sum(payments, item => item.amount))}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="space-y-2 text-sm">
            <Line label="Taxas do Mercado Pago" cents={fees} />
            <Line
              label="Devolvido aos clientes"
              cents={sum(payments, item => item.refundedAmount)}
            />
          </dl>
        </CardContent>
      </Card>

      <div
        className={cn(
          "grid gap-3 md:gap-6",
          types.length > 3 ? "grid-cols-2 md:grid-cols-4" : "md:grid-cols-3"
        )}
      >
        {types.map(type => {
          const items = payments.filter(item => typeOf(item) === type.value)
          const active = filter === type.value
          return (
            <button
              key={type.value}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(active ? null : type.value)}
              className={cn(
                "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border bg-card p-4 text-left shadow-sm",
                active && "border-primary ring-1 ring-primary"
              )}
            >
              <span>
                <span className="block font-medium">{type.label}</span>
                <span className="block text-sm text-muted-foreground">
                  {items.length === 1
                    ? "1 pagamento"
                    : `${items.length} pagamentos`}
                </span>
              </span>
              <span className="text-lg font-semibold tabular-nums">
                {money(sum(items, item => item.amount))}
              </span>
            </button>
          )
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {filter
              ? types.find(type => type.value === filter)?.label
              : "Todos os pagamentos"}
          </CardTitle>
          <CardDescription>
            Pacotes e assinaturas pagos pelo link no período
          </CardDescription>
        </CardHeader>
        <CardContent>
          {shown.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nenhum pagamento online no período
            </p>
          ) : (
            <ul className="divide-y">
              {shown.map(payment => {
                const refundOpen = openRefunds.some(
                  item => item.id === payment.id
                )
                const left =
                  Number(payment.amount) - Number(payment.refundedAmount)
                return (
                  <PaymentItem key={payment.id} payment={payment}>
                    {!refundOpen && left > 0 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="px-0 text-destructive"
                        onClick={() => setRefunding(payment)}
                      >
                        Devolver
                      </Button>
                    )}
                  </PaymentItem>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {refunding && (
        <RefundDialog
          payment={refunding}
          onClose={() => setRefunding(null)}
          onDone={refresh}
        />
      )}
    </div>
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

function PaymentItem({
  payment,
  children,
}: {
  payment: OnlinePayment
  children: React.ReactNode
}) {
  return (
    <li className="space-y-1 py-3 text-sm first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 truncate font-medium">{payment.customerName}</p>
        <p className="shrink-0 font-semibold tabular-nums">
          {formatPriceFromCents(payment.amount)}
        </p>
      </div>
      <p className="text-muted-foreground">
        {payment.kind === "package" ? "Pacote" : "Assinatura"}{" "}
        {payment.description} · {format(new Date(payment.paidAt), "dd/MM/yyyy")}{" "}
        · {typeLabel(payment)}
        {payment.automatic ? " automático" : ""}
      </p>
      {payment.netAmount && (
        <p className="text-muted-foreground">
          Depois da taxa: {formatPriceFromCents(payment.netAmount)}
        </p>
      )}
      {Number(payment.refundedAmount) > 0 && (
        <p>Devolvido: {formatPriceFromCents(payment.refundedAmount)}</p>
      )}
      {children}
    </li>
  )
}

function RefundDialog({
  payment,
  onClose,
  onDone,
}: {
  payment: OnlinePayment
  onClose: () => void
  onDone: () => void
}) {
  const left = Number(payment.amount) - Number(payment.refundedAmount)
  const [amount, setAmount] = React.useState(
    convertCentsToUnmasked(String(left))
  )
  const [cancel, setCancel] = React.useState(true)
  const amountCents = Number(convertUnmaskedToCents(amount))
  const refund = useMutation({
    mutationFn: () =>
      refundOnlinePayment({ id: payment.id, amountCents, cancel }),
    onSuccess: () => {
      toast.success("Devolução enviada ao Mercado Pago")
      onDone()
      onClose()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })
  const plan = payment.kind === "package" ? "o pacote" : "a assinatura"

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Devolver para {payment.customerName}</DialogTitle>
          <DialogDescription>
            O valor sai da sua conta do Mercado Pago e volta para quem pagou. É
            preciso ter saldo na conta.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="refund-amount">
              Valor (até {formatPriceFromCents(String(left))})
            </Label>
            <MaskInput
              id="refund-amount"
              mask="currency"
              currency="BRL"
              locale="pt-BR"
              inputMode="decimal"
              value={amount}
              onValueChange={(_masked, unmasked) => setAmount(unmasked)}
            />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="refund-cancel"
              checked={cancel}
              onCheckedChange={checked => setCancel(checked === true)}
            />
            <Label htmlFor="refund-cancel" className="font-normal">
              Também cancelar {plan} do cliente
            </Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Voltar
          </Button>
          <Button
            variant="destructive"
            disabled={
              !(amountCents > 0 && amountCents <= left) || refund.isPending
            }
            onClick={() => refund.mutate()}
          >
            {refund.isPending && <Loader2 className="size-4 animate-spin" />}
            Devolver {formatPriceFromCents(String(amountCents || 0))}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
