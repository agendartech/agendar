import { useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckCircle2, Loader2 } from "lucide-react"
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
import { getOnlinePurchase } from "@/http/public/online-payments"
import {
  clearPurchaseFromUrl,
  readPurchaseFromUrl,
  savePurchaseRef,
} from "@/lib/online-purchases"
import { onlinePurchaseKey } from "./online-purchases"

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
  const tab = purchase?.kind === "club" ? "club" : "packages"
  const close = (next: "services" | "packages" | "club") => {
    setRef(null)
    onOpenTab(next)
  }

  return (
    <Dialog open onOpenChange={open => !open && close(tab)}>
      <DialogContent>
        <DialogHeader className="items-center text-center">
          {active ? (
            <CheckCircle2 className="size-12 text-green-600" />
          ) : (
            (!purchase || purchase.status === "pending") && (
              <Loader2 className="size-12 animate-spin text-primary" />
            )
          )}
          <DialogTitle>
            {!purchase
              ? "Conferindo o pagamento"
              : active
                ? "Pagamento confirmado!"
                : purchase.status === "pending"
                  ? "Aguardando o pagamento"
                  : purchase.status === "processing"
                    ? "Cartão autorizado!"
                    : purchase.name}
          </DialogTitle>
          <DialogDescription>
            {!purchase
              ? "Só um instante."
              : active
                ? `${purchase.name} está ${purchase.kind === "club" ? "ativa" : "ativo"}. Já pode agendar o primeiro serviço.`
                : purchase.status === "pending"
                  ? "Assim que o Mercado Pago confirmar, avisamos aqui. Você pode fechar esta janela: a compra continua na lista."
                  : purchase.status === "processing"
                    ? "O Mercado Pago faz a primeira cobrança em até algumas horas e a assinatura fica ativa sozinha."
                    : "Veja a situação da sua compra na lista."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="sm:justify-center">
          {purchase?.checkoutUrl && (
            <Button variant="outline" asChild>
              <a href={purchase.checkoutUrl}>Voltar ao pagamento</a>
            </Button>
          )}
          <Button onClick={() => close(active ? "services" : tab)}>
            {active ? "Agendar agora" : "Ver minha compra"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
