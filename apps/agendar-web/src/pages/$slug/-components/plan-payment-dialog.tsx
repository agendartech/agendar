import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"
import React from "react"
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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { buyPackage, subscribeToClub } from "@/http/public/club"
import {
  type PaymentOptions,
  type StartPaymentInput,
  startOnlinePayment,
} from "@/http/public/online-payments"
import { saveCustomer } from "@/lib/customer-session"
import { getErrorMessage } from "@/lib/error-message"
import { maskPhone } from "@/lib/masks"
import { savePurchaseRef } from "@/lib/online-purchases"
import { formatPriceFromCents, onlyNumbers } from "@/lib/utils"

export interface PlanToPay {
  kind: "package" | "club"
  id: string
  name: string
  /** Centavos. */
  price: string
}

type Method = "auto" | "online" | "store"

const METHOD_TEXT: Record<
  PlanToPay["kind"],
  Partial<Record<Method, { label: string; hint: string }>>
> = {
  package: {
    online: {
      label: "Pagar agora",
      hint: "Pix ou cartão. O pacote já fica ativo.",
    },
    store: {
      label: "Pagar na loja",
      hint: "No primeiro atendimento.",
    },
  },
  club: {
    auto: {
      label: "Pagar agora, todo mês no cartão",
      hint: "Renova sozinho. Você cancela quando quiser.",
    },
    online: {
      label: "Pagar agora, só este mês",
      hint: "Pix ou cartão. Avisamos quando estiver para vencer.",
    },
    store: {
      label: "Pagar na loja",
      hint: "A 1ª mensalidade é paga no primeiro atendimento.",
    },
  },
}

/**
 * Contratar um pacote ou uma assinatura pelo link. O cliente escolhe como
 * pagar entre as formas que a loja oferece; com uma só, não há pergunta.
 */
export function PlanPaymentDialog({
  slug,
  plan,
  payment,
  // Já contratado: falta só pagar (ou renovar).
  payOnly = false,
  defaultName,
  defaultPhone,
  onClose,
}: {
  slug: string
  plan: PlanToPay
  payment: PaymentOptions
  payOnly?: boolean
  defaultName: string
  defaultPhone: string
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const methods: Method[] = [
    ...(payment.online && plan.kind === "club" ? ["auto" as const] : []),
    ...(payment.online ? ["online" as const] : []),
    ...(payment.store && !payOnly ? ["store" as const] : []),
  ]
  const [method, setMethod] = React.useState<Method>(methods[0] ?? "store")
  const [name, setName] = React.useState(defaultName)
  const [email, setEmail] = React.useState("")
  const [phone, setPhone] = React.useState(
    defaultPhone ? maskPhone(defaultPhone) : ""
  )
  const digits = onlyNumbers(phone)
  const price = formatPriceFromCents(plan.price)
  const isPackage = plan.kind === "package"

  const confirm = useMutation({
    mutationFn: async () => {
      const buyer = { name: name.trim(), phone: digits }
      if (method === "store") {
        if (isPackage) await buyPackage(slug, plan.id, buyer)
        else await subscribeToClub(slug, { planId: plan.id, ...buyer })
        return null
      }
      const input: StartPaymentInput = isPackage
        ? { type: "package", packageId: plan.id, ...buyer }
        : method === "auto"
          ? {
              type: "club-auto",
              planId: plan.id,
              email: email.trim(),
              ...buyer,
            }
          : { type: "club", planId: plan.id, ...buyer }
      return startOnlinePayment(slug, input)
    },
    onSuccess: started => {
      saveCustomer(slug, { phone: digits, name })
      if (started) {
        savePurchaseRef(slug, { id: started.id, key: started.key })
        window.location.assign(started.url)
        return
      }
      queryClient.invalidateQueries({
        queryKey: ["public", isPackage ? "packages" : "club", "me"],
      })
      toast.success(
        isPackage
          ? "Pacote escolhido! Agende o primeiro serviço e pague na loja."
          : "Assinatura feita! Agende o primeiro serviço e pague na loja."
      )
      onClose()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })
  // Continua ocupado enquanto a página do Mercado Pago abre.
  const busy = confirm.isPending || !!confirm.data

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {payOnly ? "Pagar" : isPackage ? "Escolher" : "Assinar"} {plan.name}
          </DialogTitle>
          <DialogDescription>
            {price}
            {isPackage ? "" : " por mês"}
            {methods.length === 1 && METHOD_TEXT[plan.kind][method]
              ? `. ${METHOD_TEXT[plan.kind][method]?.hint}`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={event => {
            event.preventDefault()
            confirm.mutate()
          }}
        >
          {methods.length > 1 && (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium">
                Como você quer pagar?
              </legend>
              {methods.map(option => {
                const text = METHOD_TEXT[plan.kind][option]
                return (
                  <label
                    key={option}
                    className="flex cursor-pointer items-start gap-3 rounded-md border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                  >
                    <input
                      type="radio"
                      name="payment-method"
                      value={option}
                      checked={method === option}
                      onChange={() => setMethod(option)}
                      className="mt-0.5 size-4 accent-primary"
                    />
                    <span className="min-w-0 text-sm">
                      <span className="block font-medium">{text?.label}</span>
                      <span className="text-muted-foreground">
                        {text?.hint}
                      </span>
                    </span>
                  </label>
                )
              })}
            </fieldset>
          )}
          <div className="space-y-1">
            <Label htmlFor="plan-buyer-name">Nome (obrigatório)</Label>
            <Input
              id="plan-buyer-name"
              autoComplete="name"
              value={name}
              onChange={event => setName(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="plan-buyer-phone">Celular (obrigatório)</Label>
            <Input
              id="plan-buyer-phone"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="(11) 99999-9999"
              value={phone}
              onChange={event => setPhone(maskPhone(event.target.value))}
            />
          </div>
          {method === "auto" && (
            <div className="space-y-1">
              <Label htmlFor="plan-buyer-email">E-mail (obrigatório)</Label>
              <Input
                id="plan-buyer-email"
                type="email"
                autoComplete="email"
                placeholder="voce@exemplo.com"
                value={email}
                onChange={event => setEmail(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Se você tem conta no Mercado Pago, use o e-mail dela.
              </p>
            </div>
          )}
          {method !== "store" && (
            <p className="text-xs text-muted-foreground">
              O pagamento é feito na página do Mercado Pago. Cancelando em até 7
              dias sem usar, você recebe tudo de volta. Depois, recebe a parte
              que não usou.
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Voltar
            </Button>
            <Button
              type="submit"
              disabled={
                name.trim().length < 2 ||
                digits.length < 10 ||
                (method === "auto" && !/^\S+@\S+\.\S+$/.test(email.trim())) ||
                busy
              }
            >
              {busy && <Loader2 className="size-4 animate-spin" />}
              {method === "store" ? "Confirmar" : `Pagar ${price}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
