import { BellRing, Check, Loader2 } from "lucide-react"
import React from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { onlyNumbers } from "@/lib/utils"
import {
  enableCustomerPush,
  needsHomeScreen,
  webPushSupported,
} from "@/lib/web-push"

/**
 * Depois de agendar, o cliente pode ativar os avisos no celular: recebe a
 * confirmação agora e os próximos agendamentos mesmo com o link fechado.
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
  const [state, setState] = React.useState<"idle" | "loading" | "done">("idle")
  const digits = onlyNumbers(phone ?? "")
  if (digits.length < 10) return null

  if (needsHomeScreen()) {
    return (
      <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
        Para receber avisos no iPhone, salve este link na tela de início
        (Compartilhar → Adicionar à Tela de Início) e abra por lá.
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
