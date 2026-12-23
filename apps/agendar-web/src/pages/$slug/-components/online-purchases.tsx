import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query"
import { format, parseISO } from "date-fns"
import { CreditCard, Loader2 } from "lucide-react"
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
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  cancelOnlinePurchase,
  getOnlinePurchase,
  type OnlinePurchase,
} from "@/http/public/online-payments"
import { getErrorMessage } from "@/lib/error-message"
import {
  forgetPurchaseRef,
  type PurchaseRef,
  usePurchaseRefs,
} from "@/lib/online-purchases"
import { cn, formatPriceFromCents } from "@/lib/utils"

export const onlinePurchaseKey = (slug: string, id: string) => [
  "public",
  "online-purchase",
  slug,
  id,
]

const br = (day: string) => format(parseISO(day), "dd/MM/yyyy")

const STATUS: Record<
  OnlinePurchase["status"],
  { label: string; className: string }
> = {
  pending: {
    label: "Aguardando pagamento",
    className: "bg-amber-100 text-amber-800",
  },
  processing: {
    label: "Confirmando",
    className: "bg-amber-100 text-amber-800",
  },
  active: { label: "Ativo", className: "bg-green-100 text-green-700" },
  finished: { label: "Encerrado", className: "bg-muted text-muted-foreground" },
  canceled: { label: "Cancelado", className: "bg-muted text-muted-foreground" },
  expired: { label: "Não pago", className: "bg-muted text-muted-foreground" },
  returned: { label: "Devolvido", className: "bg-red-100 text-red-700" },
}

/** Situação de quem ainda não teve o pagamento aprovado. */
const ATTEMPT = {
  waiting: {
    label: "Aguardando pagamento",
    text: "Se escolheu Pix, pague pelo app do seu banco. A confirmação chega em instantes.",
    pay: "Continuar pagamento",
  },
  review: {
    label: "Em análise",
    text: "O Mercado Pago está analisando o pagamento. Não pague de novo: se for aprovado, a compra fica ativa sozinha.",
    pay: null,
  },
  refused: {
    label: "Não aprovado",
    text: "O Mercado Pago não aprovou o pagamento e nada foi cobrado. Tente outro cartão ou pague com Pix.",
    pay: "Tentar de novo",
  },
  none: {
    label: "Falta pagar",
    text: "O pagamento não foi concluído. Se acabou de pagar, a confirmação chega em instantes.",
    pay: "Pagar agora",
  },
} as const

function detail(purchase: OnlinePurchase) {
  const { status, refund } = purchase
  if (refund && status !== "active") {
    const amount = formatPriceFromCents(refund.amount)
    const reason =
      status === "returned" ? "Não foi possível ativar esta compra. " : ""
    return refund.status === "done"
      ? `${reason}Devolvemos ${amount}. No Pix cai na conta que pagou; no cartão aparece na fatura.`
      : `${reason}A devolução de ${amount} está em andamento. A loja já foi avisada.`
  }
  if (status === "pending") {
    return ATTEMPT[purchase.attempt ?? "none"].text
  }
  if (status === "processing") {
    return "Cartão autorizado. O Mercado Pago faz a primeira cobrança em até algumas horas e a assinatura fica ativa."
  }
  if (status === "expired") return "O prazo para pagar acabou."
  if (status === "active" && purchase.sessions) {
    return `Restam ${purchase.sessions.remaining} de ${purchase.sessions.total} sessões.`
  }
  if (status === "active" && purchase.paidUntil) {
    return purchase.autoRenew
      ? `Paga até ${br(purchase.paidUntil)}. Renova sozinha no cartão.`
      : `Ativa até ${br(purchase.paidUntil)}. Não renova sozinha.`
  }
  return null
}

/**
 * Compras online deste aparelho (pacotes ou assinatura), com a situação do
 * pagamento e o cancelamento com devolução.
 */
export function OnlinePurchases({
  slug,
  kind,
  className,
}: {
  slug: string
  kind: OnlinePurchase["kind"]
  className?: string
}) {
  const refs = usePurchaseRefs(slug)
  const results = useQueries({
    queries: refs.map(ref => ({
      queryKey: onlinePurchaseKey(slug, ref.id),
      queryFn: () => getOnlinePurchase(slug, ref.id, ref.key),
      retry: 1,
      refetchInterval: (query: {
        state: { data?: OnlinePurchase; dataUpdateCount: number }
      }) => {
        const waiting = ["pending", "processing"].includes(
          query.state.data?.status ?? ""
        )
        // Confirma rápido na volta do pagamento e depois desacelera.
        return waiting
          ? query.state.dataUpdateCount < 24
            ? 5000
            : 60_000
          : false
      },
    })),
  })

  const seen = new Set<string>()
  const items = refs.flatMap((ref, index) => {
    const purchase = results[index]?.data
    if (!purchase || purchase.kind !== kind) return []
    // Página aberta e não paga some sozinha; o resto fica até o cliente tirar.
    if (purchase.status === "expired" || seen.has(purchase.targetId)) return []
    seen.add(purchase.targetId)
    return [{ ref, purchase }]
  })
  if (items.length === 0) return null
  return (
    <div className={cn("space-y-3", className)}>
      {items.map(({ ref, purchase }) => (
        <PurchaseCard
          key={ref.id}
          slug={slug}
          purchaseRef={ref}
          purchase={purchase}
        />
      ))}
    </div>
  )
}

function PurchaseCard({
  slug,
  purchaseRef,
  purchase,
}: {
  slug: string
  purchaseRef: PurchaseRef
  purchase: OnlinePurchase
}) {
  const queryClient = useQueryClient()
  const [asking, setAsking] = React.useState<"all" | "renewal" | null>(null)
  const cancel = useMutation({
    mutationFn: (mode: "all" | "renewal") =>
      cancelOnlinePurchase(slug, { ...purchaseRef, mode }),
    onSuccess: (updated, mode) => {
      queryClient.setQueryData(onlinePurchaseKey(slug, purchaseRef.id), updated)
      queryClient.invalidateQueries({ queryKey: ["public"] })
      toast.success(
        mode === "renewal" ? "Renovação cancelada" : "Compra cancelada"
      )
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  const attempt =
    purchase.status === "pending" ? ATTEMPT[purchase.attempt ?? "none"] : null
  const status = {
    ...STATUS[purchase.status],
    ...(attempt && { label: attempt.label }),
    ...(purchase.attempt === "refused" && {
      className: "bg-red-100 text-red-700",
    }),
  }
  const open = ["active", "processing"].includes(purchase.status)
  const over = ["canceled", "finished", "returned"].includes(purchase.status)
  const refundCents = Number(purchase.cancelRefund)
  const isPackage = purchase.kind === "package"
  const text = detail(purchase)

  return (
    <div className="rounded-xl border border-border bg-card p-4 text-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2 font-semibold">
          <CreditCard className="size-4 shrink-0 text-primary" />
          <span className="min-w-0 break-words">{purchase.name}</span>
        </p>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-1 text-xs font-medium",
            status.className
          )}
        >
          {status.label}
        </span>
      </div>
      <p className="mt-1 text-muted-foreground">
        Pagamento online de {formatPriceFromCents(purchase.amount)}
        {isPackage ? "" : " por mês"}
      </p>
      {text && <p className="mt-1">{text}</p>}
      <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
        {purchase.checkoutUrl && attempt?.pay && (
          <Button size="sm" asChild>
            <a href={purchase.checkoutUrl}>{attempt.pay}</a>
          </Button>
        )}
        {purchase.autoRenew && (
          <Button
            size="sm"
            variant="outline"
            disabled={cancel.isPending}
            onClick={() => setAsking("renewal")}
          >
            Parar de renovar
          </Button>
        )}
        {open && (
          <Button
            size="sm"
            variant="outline"
            className="border-destructive/40 text-destructive hover:text-destructive"
            disabled={cancel.isPending}
            onClick={() => setAsking("all")}
          >
            {cancel.isPending && <Loader2 className="size-4 animate-spin" />}
            Cancelar {isPackage ? "pacote" : "assinatura"}
          </Button>
        )}
        {(over || purchase.status === "pending") && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => forgetPurchaseRef(slug, purchaseRef.id)}
          >
            Tirar da lista
          </Button>
        )}
      </div>

      <AlertDialog
        open={asking !== null}
        onOpenChange={value => !value && setAsking(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {asking === "renewal"
                ? "Parar de renovar no cartão?"
                : `Cancelar ${purchase.name}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {asking === "renewal"
                ? `Nada mais é cobrado no cartão. ${purchase.paidUntil ? `A assinatura vale até ${br(purchase.paidUntil)}.` : ""}`
                : refundCents > 0
                  ? `Você recebe ${formatPriceFromCents(purchase.cancelRefund)} de volta, na mesma forma em que pagou. Os horários já marcados continuam, pelo preço normal do serviço.`
                  : purchase.status === "processing"
                    ? "Nada é cobrado no cartão. Se uma cobrança já tiver saído, ela é devolvida."
                    : "Pela parte já usada, não há valor a devolver. Os horários já marcados continuam, pelo preço normal do serviço."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => asking && cancel.mutate(asking)}
            >
              {asking === "renewal" ? "Parar de renovar" : "Cancelar compra"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
