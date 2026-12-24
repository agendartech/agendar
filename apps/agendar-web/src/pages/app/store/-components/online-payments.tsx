import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { format } from "date-fns"
import { CreditCard, Loader2, Store, TriangleAlert } from "lucide-react"
import { useQueryState } from "nuqs"
import React from "react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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
import { Switch } from "@/components/ui/switch"
import {
  connectMercadoPago,
  disconnectMercadoPago,
  getOnlinePayments,
  getPaymentSettings,
  type OnlinePayment,
  type PaymentSettings,
  refundOnlinePayment,
  retryOnlineRefund,
  updatePaymentSettings,
} from "@/http/online-payments/online-payments"
import { getErrorMessage } from "@/lib/error-message"
import {
  convertCentsToUnmasked,
  convertUnmaskedToCents,
  formatPriceFromCents,
} from "@/lib/utils"
import {
  ConnectGuide,
  ConnectSteps,
  StartSellingGuide,
} from "./online-payments-guide"

const KEY = ["online-payments"]

function useConnect() {
  return useMutation({
    mutationFn: connectMercadoPago,
    onSuccess: url => window.location.assign(url),
    onError: error => toast.error(getErrorMessage(error)),
  })
}

/**
 * Como a loja recebe pacotes e assinaturas vendidos pelo link: online (na
 * conta do Mercado Pago dela), na loja ou os dois.
 */
export function OnlinePayments() {
  const queryClient = useQueryClient()
  const { data: settings, isLoading } = useQuery({
    queryKey: KEY,
    queryFn: getPaymentSettings,
  })
  const connect = useConnect()
  // "inicio" na volta do Mercado Pago, com a conta recém-conectada.
  const [guide, setGuide] = useQueryState("guia")
  const save = useMutation({
    mutationFn: updatePaymentSettings,
    onSuccess: (_, saved) => {
      queryClient.setQueryData<PaymentSettings>(
        KEY,
        current => current && { ...current, ...saved }
      )
      if (saved.online && !online) setGuide("inicio")
      else toast.success("Formas de pagamento salvas")
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  const online = settings?.online ?? false

  if (isLoading || !settings) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="size-6 animate-spin" />
      </div>
    )
  }
  const { account, available, store } = settings

  return (
    <div className="max-w-lg space-y-8">
      <section className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Escolha como o cliente paga os <b>pacotes</b> e as <b>assinaturas</b>{" "}
          no seu link. Com as duas formas ligadas, ele escolhe na hora. Serviço
          avulso continua sendo pago na loja.
        </p>
        <Option
          icon={<Store className="size-5 text-primary" />}
          title="Pagamento na loja"
          description="O cliente contrata pelo link e paga no primeiro atendimento."
          checked={store}
          disabled={save.isPending || (store && !online)}
          onChange={value => save.mutate({ online, store: value })}
        />
        <Option
          icon={<CreditCard className="size-5 text-primary" />}
          title="Pagamento online"
          description={
            account
              ? "Pix e cartão pelo link. Ativa sozinho quando o pagamento é confirmado."
              : "Pix e cartão pelo link. Conecte sua conta do Mercado Pago para ligar."
          }
          checked={online}
          disabled={
            save.isPending || (!account && !available) || (online && !store)
          }
          onChange={value =>
            account
              ? save.mutate({ online: value, store })
              : setGuide("conectar")
          }
        />
        {online && account && (
          <Button
            variant="link"
            className="h-auto p-0"
            onClick={() => setGuide("inicio")}
          >
            Como começar a vender online
          </Button>
        )}
      </section>
      {guide === "conectar" && !account && (
        <ConnectGuide
          connecting={connect.isPending || !!connect.data}
          onConnect={() => connect.mutate()}
          onClose={() => setGuide(null)}
        />
      )}
      {guide === "inicio" && online && (
        <StartSellingGuide onClose={() => setGuide(null)} />
      )}
      <Account settings={settings} />
      {account && <History />}
    </div>
  )
}

function Option({
  icon,
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  icon: React.ReactNode
  title: string
  description: string
  checked: boolean
  disabled: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-md border p-3">
      <div className="flex min-w-0 gap-3">
        <span className="mt-0.5 shrink-0">{icon}</span>
        <div className="space-y-1">
          <p className="font-medium">{title}</p>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
      <Switch
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        aria-label={title}
      />
    </div>
  )
}

function Account({ settings }: { settings: PaymentSettings }) {
  const queryClient = useQueryClient()
  const { account, available, autoRenewals } = settings
  const connect = useConnect()
  const disconnect = useMutation({
    mutationFn: disconnectMercadoPago,
    onSuccess: () => {
      toast.success("Mercado Pago desconectado")
      queryClient.invalidateQueries({ queryKey: KEY })
    },
    onError: error => toast.error(getErrorMessage(error)),
  })
  const connecting = connect.isPending || !!connect.data

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Conta do Mercado Pago</h2>
      {account ? (
        <div className="space-y-3 rounded-md border p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-medium">
                {account.needsReconnect ? "Conexão perdida" : "Conectada"}
              </p>
              {account.label && (
                <p className="truncate text-sm text-muted-foreground">
                  {account.label}
                </p>
              )}
            </div>
            {account.testMode && <Badge variant="secondary">Modo teste</Badge>}
          </div>
          {account.needsReconnect && (
            <p className="flex gap-2 text-sm text-destructive">
              <TriangleAlert className="size-4 shrink-0" />O Mercado Pago
              recusou o acesso. O pagamento online fica fora do link até você
              conectar de novo.
            </p>
          )}
          {autoRenewals > 0 && (
            <p className="text-sm text-muted-foreground">
              {autoRenewals === 1
                ? "1 cliente paga a mensalidade no cartão automaticamente."
                : `${autoRenewals} clientes pagam a mensalidade no cartão automaticamente.`}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {account.needsReconnect && (
              <Button
                size="sm"
                disabled={connecting}
                onClick={() => connect.mutate()}
              >
                {connecting && <Loader2 className="size-4 animate-spin" />}
                Conectar de novo
              </Button>
            )}
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={disconnect.isPending}
                >
                  {disconnect.isPending && (
                    <Loader2 className="size-4 animate-spin" />
                  )}
                  Desconectar
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    Desconectar o Mercado Pago?
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    O link volta a oferecer só o pagamento na loja. As
                    mensalidades automáticas no cartão param, e cada cliente usa
                    até o fim do mês já pago.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Voltar</AlertDialogCancel>
                  <AlertDialogAction onClick={() => disconnect.mutate()}>
                    Desconectar
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      ) : (
        <div className="space-y-3 rounded-md border p-3">
          <p className="text-sm text-muted-foreground">
            {available
              ? "O dinheiro cai direto na sua conta. O Mercado Pago cobra a taxa dele por venda; o Agendar não cobra nada a mais."
              : "O pagamento online está quase pronto. Em breve você poderá conectar sua conta aqui."}
          </p>
          {available && <ConnectSteps />}
          <Button
            disabled={!available || connecting}
            onClick={() => connect.mutate()}
          >
            {connecting && <Loader2 className="size-4 animate-spin" />}
            Conectar Mercado Pago
          </Button>
        </div>
      )}
    </section>
  )
}

const TYPE_LABEL: Record<string, string> = {
  pix: "Pix",
  credit_card: "Cartão de crédito",
  debit_card: "Cartão de débito",
  other: "Mercado Pago",
}

function History() {
  const queryClient = useQueryClient()
  const { data: payments = [] } = useQuery({
    queryKey: [...KEY, "history"],
    queryFn: getOnlinePayments,
  })
  const [refunding, setRefunding] = React.useState<OnlinePayment | null>(null)
  const refresh = () => queryClient.invalidateQueries({ queryKey: KEY })
  const retry = useMutation({
    mutationFn: retryOnlineRefund,
    onSuccess: () => toast.success("Devolução concluída"),
    onError: error => toast.error(getErrorMessage(error)),
    onSettled: refresh,
  })

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Pagamentos recebidos online</h2>
      {payments.length === 0 ? (
        <p className="rounded-md border p-4 text-sm text-muted-foreground">
          Nenhum pagamento online ainda.
        </p>
      ) : (
        <ul className="divide-y rounded-md border">
          {payments.map(payment => {
            const left = Number(payment.amount) - Number(payment.refundedAmount)
            const waiting =
              payment.refund?.status === "failed" ||
              payment.refund?.status === "pending"
            return (
              <li key={payment.id} className="space-y-1 p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 truncate font-medium">
                    {payment.customerName}
                  </p>
                  <p className="shrink-0 font-semibold">
                    {formatPriceFromCents(payment.amount)}
                  </p>
                </div>
                <p className="text-muted-foreground">
                  {payment.kind === "package" ? "Pacote" : "Assinatura"}{" "}
                  {payment.description} ·{" "}
                  {format(new Date(payment.paidAt), "dd/MM/yyyy")} ·{" "}
                  {TYPE_LABEL[payment.paymentType ?? "other"]}
                  {payment.automatic ? " automático" : ""}
                </p>
                {payment.netAmount && (
                  <p className="text-muted-foreground">
                    Depois da taxa: {formatPriceFromCents(payment.netAmount)}
                  </p>
                )}
                {Number(payment.refundedAmount) > 0 && (
                  <p>
                    Devolvido: {formatPriceFromCents(payment.refundedAmount)}
                  </p>
                )}
                {waiting && payment.refund && (
                  <p className="text-destructive">
                    Falta devolver {formatPriceFromCents(payment.refund.amount)}
                    {payment.refund.error ? `. ${payment.refund.error}.` : "."}
                  </p>
                )}
                {waiting ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={retry.isPending}
                    onClick={() => retry.mutate(payment.id)}
                  >
                    Tentar devolver de novo
                  </Button>
                ) : (
                  left > 0 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="px-0 text-destructive"
                      onClick={() => setRefunding(payment)}
                    >
                      Devolver
                    </Button>
                  )
                )}
              </li>
            )
          })}
        </ul>
      )}
      {refunding && (
        <RefundDialog
          payment={refunding}
          onClose={() => setRefunding(null)}
          onDone={refresh}
        />
      )}
    </section>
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
