import type { RegisteredRouter } from "@tanstack/react-router"

// O Safari do iPhone reabre a aba no endereço em que ela ficou, mesmo no dia
// seguinte. Quem volta ao painel depois de um tempo fora espera a tela
// inicial, não a última que usou. Links e avisos que apontam para uma tela
// específica continuam abrindo nela.

const LEFT_KEY = "agendar.left-at"
const AWAY_LIMIT_MS = 30 * 60_000
const HOME = "/app"
/** Enviada pelo `public/sw.js` ao tocar num aviso com a tela já aberta. */
const NOTIFICATION_MESSAGE = "agendar.notification-opened"

// sessionStorage é de cada aba e sobrevive quando o Safari a descarrega.
function rememberLeaving() {
  try {
    sessionStorage.setItem(
      LEFT_KEY,
      JSON.stringify({ href: window.location.href, at: Date.now() })
    )
  } catch {
    // sem armazenamento: a aba só não volta para o início
  }
}

/** Lê e apaga: cada saída vale para uma volta só. */
function takeLeaving(): { href: string; at: number } | null {
  try {
    const raw = sessionStorage.getItem(LEFT_KEY)
    sessionStorage.removeItem(LEFT_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

/** Ficou fora tempo demais e voltou à mesma tela interna do painel. */
function returnedAfterLongTime() {
  const left = takeLeaving()
  return (
    !!left &&
    // Endereço diferente é um link novo aberto nesta aba.
    left.href === window.location.href &&
    window.location.pathname.startsWith(`${HOME}/`) &&
    Date.now() - left.at >= AWAY_LIMIT_MS
  )
}

/** Aba recarregada pelo navegador: chamar antes de criar o router. */
export function restoreAtDashboard() {
  if (returnedAfterLongTime()) window.history.replaceState(null, "", HOME)
}

/** Aba que continuou na memória. */
export function returnToDashboard(router: RegisteredRouter) {
  // Não tira da tela quem deixou algo preenchido ou uma janela aberta.
  let edited = false
  document.addEventListener("input", () => {
    edited = true
  })
  router.subscribe("onResolved", event => {
    if (event.pathChanged) edited = false
  })

  function onReturn() {
    if (!returnedAfterLongTime()) return
    const busy =
      edited || document.querySelector('[role="dialog"], [role="alertdialog"]')
    if (!busy) router.navigate({ to: HOME })
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") rememberLeaving()
    else onReturn()
  })
  window.addEventListener("pagehide", rememberLeaving)
  window.addEventListener("pageshow", event => {
    if (event.persisted) onReturn()
  })

  // Tocou num aviso: a tela pedida vale mais que o início, tenha a mensagem
  // chegado antes ou depois da volta.
  navigator.serviceWorker?.addEventListener("message", event => {
    if (event.data?.type !== NOTIFICATION_MESSAGE) return
    takeLeaving()
    const url = new URL(event.data.url, window.location.origin)
    if (url.origin !== window.location.origin) return
    if (url.href !== window.location.href) {
      router.navigate({ href: url.pathname + url.search + url.hash })
    }
  })
}
