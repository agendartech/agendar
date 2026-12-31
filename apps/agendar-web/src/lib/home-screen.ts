import React from "react"
import { env } from "@/env"

/** Como o atalho é salvo neste celular. */
export type HomeScreenMode = "install" | "iphone" | "open-in-browser" | "menu"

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

export function isIphoneOrIpad() {
  const ua = navigator.userAgent
  // O iPad se apresenta como Mac, mas tem tela de toque.
  return (
    /iPhone|iPad|iPod/.test(ua) ||
    (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  )
}

function currentMode(): HomeScreenMode | null {
  if (typeof window === "undefined" || installed || openedAsApp()) return null
  if (installPrompt) return "install"
  const ua = navigator.userAgent
  // Navegador de dentro do Instagram/Facebook não cria atalho.
  if (/Instagram|FBAN|FBAV|Line\//i.test(ua)) return "open-in-browser"
  if (isIphoneOrIpad()) return "iphone"
  return "menu"
}

interface HomeScreenHead {
  manifest: string
  icon: string
  title: string
}

/**
 * Coloca no <head> o manifesto, o ícone e o nome do atalho. Devolve a função
 * que retira tudo.
 */
export function setHomeScreenHead({ manifest, icon, title }: HomeScreenHead) {
  const link = (rel: string, href: string) => {
    document.head.querySelector(`link[rel="${rel}"]`)?.remove()
    return Object.assign(document.createElement("link"), { rel, href })
  }
  const meta = (name: string, content: string) => {
    document.head.querySelector(`meta[name="${name}"]`)?.remove()
    return Object.assign(document.createElement("meta"), { name, content })
  }
  const elements = [
    link("manifest", manifest),
    link("apple-touch-icon", icon),
    meta("apple-mobile-web-app-capable", "yes"),
    meta("mobile-web-app-capable", "yes"),
    meta("apple-mobile-web-app-title", title),
  ]
  document.head.append(...elements)
  return () => {
    for (const element of elements) element.remove()
  }
}

interface PanelStore {
  slug: string
  name: string
  logoUrl: string | null
}

/**
 * Atalho do painel (dono e profissional), com o nome e a logo da loja. Sem
 * logo cadastrada fica o ícone do Agendar. No login ainda não se sabe a loja:
 * o atalho sai como "Agendar" e abre o painel do mesmo jeito.
 *
 * `undefined` é loja ainda carregando: nada vai para o <head>, para o celular
 * não guardar o nome "Agendar" antes do nome da loja.
 */
export function usePanelHomeScreen(store: PanelStore | null | undefined) {
  const loading = store === undefined
  const { slug, name, logoUrl } = store ?? {}

  React.useEffect(() => {
    if (loading) return
    const api = env.VITE_API_URL.replace(/\/+$/, "")
    const removeHead = setHomeScreenHead({
      manifest: slug
        ? `${api}/public/${slug}/painel.webmanifest`
        : "/app.webmanifest",
      // Mudou a imagem: aumente o v, senão o celular usa a guardada.
      icon: logoUrl || "/app-icon.png?v=2",
      title: name || "Agendar",
    })
    // O Safari também sugere o título da página como nome do atalho.
    document.title = name || "Agendar"
    return () => {
      removeHead()
      document.title = "Agendar"
    }
  }, [loading, slug, name, logoUrl])
}

/**
 * Estado do "salvar atalho": `mode` é nulo quando o atalho já existe ou já foi
 * aberto por ele. `save` abre o pedido do Chrome ou, sem ele, o passo a passo.
 */
export function useSaveToHomeScreen() {
  const [mode, setMode] = React.useState<HomeScreenMode | null>(currentMode)
  const [helpOpen, setHelpOpen] = React.useState(false)

  React.useEffect(() => {
    const update = () => setMode(currentMode())
    listeners.add(update)
    update()
    return () => {
      listeners.delete(update)
    }
  }, [])

  async function save() {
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

  return { mode, save, helpOpen, setHelpOpen }
}
