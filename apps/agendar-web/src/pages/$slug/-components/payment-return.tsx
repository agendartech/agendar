import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  CheckCircle2,
  CircleAlert,
  CircleX,
  Clock,
  Loader2,
} from "lucide-react"
import React from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  getOnlinePurchase,
  type OnlinePurchase,
} from "@/http/public/online-payments"
import {
  clearPurchaseFromUrl,
  readPurchaseFromUrl,
  returnedApproved,
  savePurchaseRef,
} from "@/lib/online-purchases"
import { onlinePurchaseKey } from "./online-purchases"

interface View {
  icon: React.ReactNode
  title: string
  text: string
  /** Botão que leva de volta ao Mercado Pago, quando ainda falta pagar. */
  pay?: string
}

/**
 * `approved`: o Mercado Pago já disse que aprovou, e falta só a confirmação
 * chegar ao servidor.
 */
function viewOf(purchase: OnlinePurchase | undefined, approved: boolean): View {
  const loading = <Loader2 className="size-12 animate-spin text-primary" />
  if (!purchase) {
    return {
      icon: loading,
      title: "Conferindo o pagamento",
      text: "Só um instante.",
    }
  }
  const isClub = purchase.kind === "club"
  if (purchase.status === "active") {
    return {
      icon: <CheckCircle2 className="size-12 text-green-600" />,
      title: "Pagamento confirmado!",
      text: `${purchase.name} está ${isClub ? "ativa" : "ativo"}. Já pode agendar o primeiro serviço.`,
    }
  }
  if (purchase.status === "processing") {
    return {
      icon: <CheckCircle2 className="size-12 text-green-600" />,
      title: "Cartão autorizado!",
      text: "O Mercado Pago faz a primeira cobrança em até algumas horas e a assinatura fica ativa sozinha.",
    }
  }
  if (purchase.status !== "pending") {
    return {
      icon: null,
      title: purchase.name,
      text: "Veja a situação da sua compra na lista.",
    }
  }
  if (purchase.attempt === "refused") {
    return {
      icon: <CircleX className="size-12 text-destructive" />,
      title: "Pagamento não aprovado",
      text: "O Mercado Pago não aprovou o pagamento e nada foi cobrado. Tente outro cartão ou pague com Pix.",
      pay: "Tentar de novo",
    }
  }
  if (purchase.attempt === "review") {
    return {
      icon: <Clock className="size-12 text-amber-600" />,
      title: "Pagamento em análise",
      text: "O Mercado Pago está analisando o pagamento, o que pode levar até 2 dias úteis. Não pague de novo: se for aprovado, a compra fica ativa sozinha.",
    }
  }
  if (purchase.attempt === "waiting" || approved) {
    return {
      icon: loading,
      title: "Aguardando o pagamento",
      text: approved
        ? "O pagamento foi feito e está sendo confirmado. Você pode fechar esta janela: a compra continua na lista."
        : "Se escolheu Pix, pague pelo app do seu banco. Assim que cair, avisamos aqui. Você pode fechar esta janela: a compra continua na lista.",
      pay: approved ? undefined : "Voltar ao pagamento",
    }
  }
  return {
    icon: <CircleAlert className="size-12 text-amber-600" />,
    title: "Você ainda não pagou",
    text: `O pagamento não foi concluído e nada foi cobrado. Para ativar ${isClub ? "a assinatura" : "o pacote"}, volte e pague. Se acabou de pagar, espere um pouco: a confirmação aparece aqui sozinha.`,
    pay: "Pagar agora",
  }
}

/** Volta do Mercado Pago: guarda a compra e mostra se já foi confirmada. */
export function PaymentReturn({
  slug,
  onOpenTab,
}: {
  slug: string
  onOpenTab: (tab: "services" | "packages" | "club") => void
}) {
  const queryClient = useQueryClient()
  const [ref, setRef] = React.useState(readPurchaseFromUrl)
  // Lido antes de o endereço ser limpo.
  const [approved] = React.useState(returnedApproved)

  React.useEffect(() => {
    if (!ref) return
    savePurchaseRef(slug, ref)
    clearPurchaseFromUrl()
  }, [ref, slug])

  const { data: purchase, isError } = useQuery({
    queryKey: onlinePurchaseKey(slug, ref?.id ?? ""),
    queryFn: () => getOnlinePurchase(slug, ref!.id, ref!.key),
    enabled: !!ref,
    refetchInterval: query =>
      query.state.data?.status === "pending" ? 5000 : false,
  })

  const active = purchase?.status === "active"
  React.useEffect(() => {
    if (!active) return
    queryClient.invalidateQueries({ queryKey: ["public", "packages", "me"] })
    queryClient.invalidateQueries({ queryKey: ["public", "club", "me"] })
  }, [active, queryClient])

  if (!ref || isError) return null
  const view = viewOf(purchase, approved)
  const payUrl = view.pay ? purchase?.checkoutUrl : null
  const tab = purchase?.kind === "club" ? "club" : "packages"
  const close = (next: "services" | "packages" | "club") => {
    setRef(null)
    onOpenTab(next)
  }

  return (
    <Dialog open onOpenChange={open => !open && close(tab)}>
      <DialogContent>
        <DialogHeader className="items-center text-center">
          {view.icon}
          <DialogTitle>{view.title}</DialogTitle>
          <DialogDescription>{view.text}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="sm:justify-center">
          <Button
            variant={payUrl ? "outline" : "default"}
            onClick={() => close(active ? "services" : tab)}
          >
            {active ? "Agendar agora" : "Ver minha compra"}
          </Button>
          {payUrl && (
            <Button asChild>
              <a href={payUrl}>{view.pay}</a>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
