import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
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
import { Switch } from "@/components/ui/switch"
import {
  connectMercadoPago,
  disconnectMercadoPago,
  getPaymentSettings,
  type PaymentSettings,
  updatePaymentSettings,
} from "@/http/online-payments/online-payments"
import { getErrorMessage } from "@/lib/error-message"
import { ConnectGuide, StartSellingGuide } from "./online-payments-guide"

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
 * conta do Mercado Pago dela), na loja ou os dois. O que foi recebido fica em
 * Relatórios, aba Pagamentos online.
 */
export function OnlinePayments({
  scrollTo,
}: {
  /** Rola a página até aqui quando terminar de carregar. */
  scrollTo: boolean
}) {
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

  const contentRef = React.useRef<HTMLDivElement>(null)
  const ready = !!settings
  React.useEffect(() => {
    if (scrollTo && ready) contentRef.current?.scrollIntoView()
  }, [scrollTo, ready])

  if (isLoading || !settings) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="size-6 animate-spin" />
      </div>
    )
  }
  const { account, available, store } = settings

  return (
    <div ref={contentRef} className="max-w-lg scroll-mt-32 space-y-8 lg:grid lg:max-w-none lg:grid-cols-2 lg:items-start lg:gap-8 lg:space-y-0">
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
      <Account settings={settings} onConnect={() => setGuide("conectar")} />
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

function Account({
  settings,
  onConnect,
}: {
  settings: PaymentSettings
  /** Abre os passos para conectar a conta. */
  onConnect: () => void
}) {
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
      <h3 className="font-medium">Conta do Mercado Pago</h3>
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
          <Button disabled={!available} onClick={onConnect}>
            Conectar Mercado Pago
          </Button>
        </div>
      )}
    </section>
  )
}
