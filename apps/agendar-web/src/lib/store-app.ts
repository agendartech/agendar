/**
 * Aplicativo das lojas (Play Store e App Store): o painel roda dentro dele,
 * em `apps/agendar-mobile/src/components/panel.tsx`. O que o navegador faz e
 * o aplicativo não (compartilhar arquivo, imprimir, sair) vai por mensagem.
 * Mudou uma mensagem aqui, mude também em `src/lib/panel-bridge.ts` de lá.
 */
type StoreAppMessage =
  | { type: "login-needed" }
  | { type: "sign-out" }
  | { type: "delete-account" }
  | { type: "theme"; dark: boolean }
  | { type: "copy"; text: string }
  | { type: "print"; html: string }
  | { type: "share-file"; name: string; mimeType: string; base64: string }

interface AppWindow {
  ReactNativeWebView?: { postMessage: (message: string) => void }
}

/**
 * Aberto pelo aplicativo das lojas. Nele não se mostra plano, preço nem
 * assinatura do Agendar: a Apple e o Google não permitem.
 */
export const inStoreApp =
  typeof navigator !== "undefined" && /AgendarApp\//.test(navigator.userAgent)

export function sendToStoreApp(message: StoreAppMessage) {
  ;(window as AppWindow).ReactNativeWebView?.postMessage(
    JSON.stringify(message)
  )
}

/** Abre a lista de compartilhar do celular (WhatsApp, salvar, e-mail...). */
export function shareFileInStoreApp(file: File) {
  return new Promise<void>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error)
    reader.onload = () => {
      sendToStoreApp({
        type: "share-file",
        name: file.name,
        mimeType: file.type,
        // "data:<tipo>;base64,<conteúdo>"
        base64: String(reader.result).split(",")[1] ?? "",
      })
      resolve()
    }
    reader.readAsDataURL(file)
  })
}

export async function copyText(text: string) {
  if (inStoreApp) sendToStoreApp({ type: "copy", text })
  else await navigator.clipboard.writeText(text)
}
