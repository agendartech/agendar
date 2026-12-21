import { Menu, Share, Smartphone } from "lucide-react"
import React from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { env } from "@/env"
import { useSavedCustomer } from "@/lib/customer-session"

/** Como o cliente salva o atalho neste celular. */
type Mode = "install" | "iphone" | "open-in-browser" | "menu"

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

// O Chrome avisa uma vez que o atalho pode ser criado; guardamos o aviso
// para o botão usar depois (o evento chega antes de a tela montar).
let installPrompt: InstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()
const notify = () => {
  for (const listener of listeners) listener()
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault()
    installPrompt = e as InstallPromptEvent
    notify()
  })
  window.addEventListener("appinstalled", () => {
    installed = true
    installPrompt = null
    notify()
  })
}

function openedAsApp() {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

function currentMode(): Mode | null {
  if (typeof window === "undefined" || installed || openedAsApp()) return null
  if (installPrompt) return "install"
  const ua = navigator.userAgent
  // Navegador de dentro do Instagram/Facebook não cria atalho.
  if (/Instagram|FBAN|FBAV|Line\//i.test(ua)) return "open-in-browser"
  const iphone =
    /iPhone|iPad|iPod/.test(ua) ||
    (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  if (iphone) return "iphone"
  return "menu"
}

/** Coloca no <head> o manifesto e o ícone do salão. */
function prepareHead(
  slug: string,
  name: string,
  logoUrl: string | null,
  customerPhone: string | null
) {
  const api = env.VITE_API_URL.replace(/\/+$/, "")
  const set = (selector: string, create: () => HTMLElement) => {
    document.head.querySelector(selector)?.remove()
    document.head.appendChild(create())
  }
  const link = (rel: string, href: string) => () =>
    Object.assign(document.createElement("link"), { rel, href })
  const meta = (name: string, content: string) => () =>
    Object.assign(document.createElement("meta"), { name, content })

  set(
    'link[rel="manifest"]',
    link(
      "manifest",
      `${api}/public/${slug}/manifest.webmanifest${
        customerPhone ? `?cliente=${customerPhone}` : ""
      }`
    )
  )
  set(
    'link[rel="apple-touch-icon"]',
    link("apple-touch-icon", logoUrl || "/agendar-logo.png")
  )
  set(
    'meta[name="apple-mobile-web-app-capable"]',
    meta("apple-mobile-web-app-capable", "yes")
  )
  set(
    'meta[name="mobile-web-app-capable"]',
    meta("mobile-web-app-capable", "yes")
  )
  set(
    'meta[name="apple-mobile-web-app-title"]',
    meta("apple-mobile-web-app-title", name)
  )
}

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
  const [mode, setMode] = React.useState<Mode | null>(currentMode)
  const [helpOpen, setHelpOpen] = React.useState(false)

  React.useEffect(() => {
    const update = () => setMode(currentMode())
    listeners.add(update)
    update()
    return () => {
      listeners.delete(update)
    }
  }, [])

  const customerPhone = useSavedCustomer(slug)?.phone ?? null

  React.useEffect(() => {
    prepareHead(slug, name, logoUrl, customerPhone)
  }, [slug, name, logoUrl, customerPhone])

  if (!mode) return null

  async function handleClick() {
    if (mode === "install" && installPrompt) {
      const prompt = installPrompt
      await prompt.prompt()
      const { outcome } = await prompt.userChoice
      installPrompt = null // O Chrome só deixa usar o aviso uma vez.
      if (outcome === "accepted") installed = true
      notify()
      return
    }
    setHelpOpen(true)
  }

  return (
    <>
      <Button
        variant="outline"
        className="flex-1 sm:flex-none whitespace-nowrap"
        onClick={handleClick}
      >
        <Smartphone className="h-4 w-4" />
        Salvar atalho no celular
      </Button>

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Salve {name} no seu celular</DialogTitle>
            <DialogDescription>
              Fica um ícone na tela inicial para agendar com um toque, sem
              precisar procurar o link.
            </DialogDescription>
          </DialogHeader>
          {mode === "iphone" && (
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              <li>
                Na barra de baixo do Safari, toque no botão de menu{" "}
                <Menu className="inline size-4 align-text-bottom" /> (as{" "}
                <strong>três linhas</strong> ao lado do endereço).
              </li>
              <li>
                Toque em <strong>Compartilhar</strong>{" "}
                <Share className="inline size-4 align-text-bottom" />.
              </li>
              <li>
                Role a lista e escolha{" "}
                <strong>Adicionar à Tela de Início</strong>. Se não aparecer,
                toque antes em <strong>Ver Mais</strong>.
              </li>
              <li>
                Toque em <strong>Adicionar</strong>.
              </li>
            </ol>
          )}
          {mode === "open-in-browser" && (
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              <li>
                Toque nos <strong>três pontinhos</strong> no canto da tela.
              </li>
              <li>
                Escolha <strong>Abrir no navegador</strong> (Chrome ou Safari).
              </li>
              <li>
                No navegador, toque de novo em{" "}
                <strong>Salvar atalho no celular</strong>.
              </li>
            </ol>
          )}
          {mode === "menu" && (
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              <li>
                Abra o menu do navegador (os <strong>três pontinhos</strong>).
              </li>
              <li>
                Escolha <strong>Adicionar à tela inicial</strong> ou{" "}
                <strong>Instalar app</strong>.
              </li>
              <li>Confirme.</li>
            </ol>
          )}
          <Button onClick={() => setHelpOpen(false)}>Entendi</Button>
        </DialogContent>
      </Dialog>
    </>
  )
}
