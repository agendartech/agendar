import { BellRing, Check, Loader2 } from "lucide-react"
import React from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { onlyNumbers } from "@/lib/utils"
import {
  currentPushPermission,
  enableCustomerPush,
  needsHomeScreen,
  webPushSupported,
} from "@/lib/web-push"

/**
 * Avisos do cliente no celular. Se ele permitiu (no toque em "Confirmar" ou
 * antes), o aparelho é inscrito sozinho e a confirmação chega na hora. Se
 * não, fica o botão para ativar depois.
 */
export function CustomerPushOptIn({
  slug,
  phone,
  appointmentId,
}: {
  slug: string
  phone: string | null | undefined
  appointmentId?: string
}) {
  const [state, setState] = React.useState<"idle" | "loading" | "done">(
    "loading"
  )
  const digits = onlyNumbers(phone ?? "")

  // Ativação automática: espera a resposta do pedido feito ao confirmar.
  React.useEffect(() => {
    let active = true
    ;(async () => {
      if (digits.length < 10 || !webPushSupported() || needsHomeScreen()) {
        return setState("idle")
      }
      const permission = await currentPushPermission()
      if (!active) return
      if (permission !== "granted") return setState("idle")
      try {
        const ok = await enableCustomerPush(slug, digits, appointmentId)
        if (active) setState(ok ? "done" : "idle")
      } catch {
        if (active) setState("idle")
      }
    })()
    return () => {
      active = false
    }
  }, [slug, digits, appointmentId])

  if (digits.length < 10) return null

  if (needsHomeScreen()) {
    return (
      <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
        Para receber avisos no iPhone, salve este link na tela de início (menu ☰
        do Safari → Compartilhar → Adicionar à Tela de Início) e abra por lá.
      </p>
    )
  }
  if (!webPushSupported()) return null

  if (state === "done") {
    return (
      <p className="flex items-center justify-center gap-1.5 text-sm font-medium text-green-700">
        <Check className="size-4" /> Avisos ativados neste celular
      </p>
    )
  }

  return (
    <Button
      variant="outline"
      className="w-full"
      disabled={state === "loading"}
      onClick={async () => {
        setState("loading")
        try {
          const ok = await enableCustomerPush(slug, digits, appointmentId)
          if (ok) setState("done")
          else {
            setState("idle")
            toast.error("Permita as notificações no navegador para ativar.")
          }
        } catch {
          setState("idle")
          toast.error("Não foi possível ativar os avisos.")
        }
      }}
    >
      {state === "loading" ? (
        <Loader2 className="size-4 animate-spin" />
      ) : (
        <BellRing className="size-4" />
      )}
      Receber avisos no celular
    </Button>
  )
}
