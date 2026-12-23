import { Smartphone } from "lucide-react"
import React from "react"
import { HomeScreenHelp } from "@/components/home-screen-help"
import { Button } from "@/components/ui/button"
import { env } from "@/env"
import { useSavedCustomer } from "@/lib/customer-session"
import { setHomeScreenHead, useSaveToHomeScreen } from "@/lib/home-screen"

const BUTTON_LABEL = "Salvar atalho no celular"

/**
 * Botão "Salvar atalho no celular" do link do salão (como no PedeA): no Android
 * abre o pedido de instalação do Chrome; no iPhone e nos outros casos
 * explica o passo a passo. Some quando o link já foi aberto pelo atalho.
 */
export function SaveToHomeScreen({
  slug,
  name,
  logoUrl,
}: {
  slug: string
  name: string
  logoUrl: string | null
}) {
  const { mode, save, helpOpen, setHelpOpen } = useSaveToHomeScreen()
  const customerPhone = useSavedCustomer(slug)?.phone ?? null

  React.useEffect(() => {
    const api = env.VITE_API_URL.replace(/\/+$/, "")
    const query = customerPhone ? `?cliente=${customerPhone}` : ""
    setHomeScreenHead({
      manifest: `${api}/public/${slug}/manifest.webmanifest${query}`,
      icon: logoUrl || "/agendar-logo.png",
      title: name,
    })
  }, [slug, name, logoUrl, customerPhone])

  if (!mode) return null

  return (
    <>
      <Button
        variant="outline"
        className="flex-1 sm:flex-none whitespace-nowrap"
        onClick={save}
      >
        <Smartphone className="h-4 w-4" />
        {BUTTON_LABEL}
      </Button>

      <HomeScreenHelp
        mode={mode}
        name={name}
        description="Fica um ícone na tela inicial para agendar com um toque, sem precisar procurar o link."
        buttonLabel={BUTTON_LABEL}
        open={helpOpen}
        onOpenChange={setHelpOpen}
      />
    </>
  )
}
