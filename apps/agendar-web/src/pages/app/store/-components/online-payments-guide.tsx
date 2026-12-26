import { Link } from "@tanstack/react-router"
import { CheckCircle2, Copy, ExternalLink, Loader2 } from "lucide-react"
import type React from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useEstablishment } from "@/hooks/use-establishment"
import { copyText } from "@/lib/store-app"

const NEW_ACCOUNT_URL = "https://www.mercadopago.com.br/conta"

/** O que o dono faz, uma vez só, para começar a receber online. */
export function ConnectSteps() {
  return (
    <ol className="space-y-4 text-sm">
      <Step number={1} title="Tenha uma conta no Mercado Pago">
        <p>
          Serve com CPF ou CNPJ. Se você já compra no Mercado Livre, pode usar a
          mesma conta.
        </p>
        <Button size="sm" variant="outline" className="mt-2" asChild>
          <a href={NEW_ACCOUNT_URL} target="_blank" rel="noopener noreferrer">
            Ainda não tenho conta
            <ExternalLink className="size-4" />
          </a>
        </Button>
      </Step>
      <Step number={2} title="Cadastre uma chave Pix nela">
        <p>
          No app do Mercado Pago: Pix, Suas chaves, Cadastrar chave. Pode ser a
          chave aleatória. Sem ela, o cliente só consegue pagar com cartão.
        </p>
      </Step>
      <Step number={3} title="Conecte a conta ao Agendar">
        <p>Toque no botão abaixo, entre na sua conta e autorize.</p>
      </Step>
    </ol>
  )
}

function Step({
  number,
  title,
  children,
}: {
  number: number
  title: string
  children: React.ReactNode
}) {
  return (
    <li className="flex gap-3">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
        {number}
      </span>
      <div className="min-w-0 text-muted-foreground">
        <p className="font-medium text-foreground">{title}</p>
        {children}
      </div>
    </li>
  )
}

/** Ligou o online sem conta: mostra o que falta e leva para conectar. */
export function ConnectGuide({
  connecting,
  onConnect,
  onClose,
}: {
  connecting: boolean
  onConnect: () => void
  onClose: () => void
}) {
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Receba online em 3 passos</DialogTitle>
          <DialogDescription>
            Você faz isto uma vez só. O pagamento online liga sozinho no fim.
          </DialogDescription>
        </DialogHeader>
        <ConnectSteps />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Agora não
          </Button>
          <Button disabled={connecting} onClick={onConnect}>
            {connecting && <Loader2 className="size-4 animate-spin" />}
            Conectar Mercado Pago
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Pagamento online ligado: o que fazer para começar a vender. */
export function StartSellingGuide({ onClose }: { onClose: () => void }) {
  const { establishment } = useEstablishment()
  const url = establishment
    ? `${window.location.origin}/${establishment.slug}`
    : null

  async function copyLink() {
    if (!url) return
    try {
      await copyText(url)
      toast.success("Link copiado")
    } catch {
      toast.error("Não foi possível copiar o link")
    }
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader className="items-center text-center">
          <CheckCircle2 className="size-12 text-green-600" />
          <DialogTitle>Pagamento online ligado!</DialogTitle>
          <DialogDescription>
            Veja como começar a receber pelo seu link.
          </DialogDescription>
        </DialogHeader>
        <ol className="space-y-4 text-sm">
          <Step number={1} title="Deixe um pacote ou assinatura à venda">
            <p>É isso que o cliente paga online. Precisa estar ativo.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" asChild>
                <Link to="/app/packages">Pacotes</Link>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link to="/app/club">Assinaturas</Link>
              </Button>
            </div>
          </Step>
          <Step number={2} title="Envie seu link aos clientes">
            <p>
              O cliente escolhe, toca em "Pagar agora" e paga com Pix ou cartão.
              O pacote ou a assinatura fica ativo sozinho.
            </p>
            <Button
              size="sm"
              variant="outline"
              className="mt-2"
              disabled={!url}
              onClick={copyLink}
            >
              <Copy className="size-4" />
              Copiar meu link
            </Button>
          </Step>
          <Step number={3} title="Acompanhe os recebimentos">
            <p>
              Cada venda aparece nos relatórios, separada em Pix, crédito e
              débito. O dinheiro fica na sua conta do Mercado Pago, e você
              transfere para o seu banco quando quiser.
            </p>
            <Button size="sm" variant="outline" className="mt-2" asChild>
              <Link to="/app/dashboard" search={{ tab: "online" } as never}>
                Ver pagamentos online
              </Link>
            </Button>
          </Step>
          <Step number={4} title="Deixe um saldo para devoluções">
            <p>
              Se o cliente cancelar, a parte não usada volta para ele sozinha,
              saindo do seu saldo no Mercado Pago. Sem saldo, avisamos você.
            </p>
          </Step>
        </ol>
        <DialogFooter>
          <Button onClick={onClose}>Entendi</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
