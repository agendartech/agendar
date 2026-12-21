import { reloadForNewVersion } from "./stale-chunk"

// O atalho salvo na Tela de Início do iPhone (e uma aba esquecida aberta)
// não recarrega a página ao ser reaberto: o iOS só "acorda" o app que já
// estava na memória, com o JS antigo. Para que um deploy novo apareça, ao
// voltar para o app (e a cada 5 min com ele aberto) baixamos o index.html
// atual e comparamos o script principal com o que está rodando. Se mudou,
// recarregamos a página.

const CHECK_INTERVAL_MS = 5 * 60_000
const ENTRY_PATTERN = /\/assets\/index-[\w-]+\.js/

function currentEntry() {
  const scripts = document.querySelectorAll<HTMLScriptElement>(
    'script[type="module"][src]'
  )
  for (const script of scripts) {
    const match = script.src.match(ENTRY_PATTERN)
    if (match) return match[0]
  }
  return null
}

async function latestEntry() {
  const response = await fetch(`/?v=${Date.now()}`, { cache: "no-store" })
  if (!response.ok) return null
  return (await response.text()).match(ENTRY_PATTERN)?.[0] ?? null
}

export function watchForNewVersion() {
  const running = currentEntry()
  if (!running) return // em dev (vite) não há arquivo com hash

  let checking = false
  async function check() {
    if (checking || document.visibilityState !== "visible") return
    checking = true
    try {
      const latest = await latestEntry()
      if (latest && latest !== running) reloadForNewVersion()
    } catch {
      // sem internet ou servidor acordando: tenta de novo na próxima vez
    } finally {
      checking = false
    }
  }

  document.addEventListener("visibilitychange", check)
  window.addEventListener("pageshow", event => {
    if (event.persisted) check()
  })
  window.addEventListener("focus", check)
  setInterval(check, CHECK_INTERVAL_MS)
}
