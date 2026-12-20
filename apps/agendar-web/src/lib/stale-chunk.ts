// Depois de um deploy novo, os arquivos JS antigos deixam de existir no
// servidor. Uma aba que ficou aberta (ou o atalho salvo no celular) ainda
// aponta para eles e, ao trocar de tela, o import da página falha
// ("Importing a module script failed" no Safari). Nesses casos basta
// recarregar a página uma vez para pegar a versão nova.

const RELOAD_KEY = "agendar.stale-chunk-reload"
const RELOAD_WINDOW_MS = 10_000

const CHUNK_ERROR_PATTERNS = [
  "Importing a module script failed",
  "Failed to fetch dynamically imported module",
  "error loading dynamically imported module",
  "Unable to preload CSS",
  "is not a valid JavaScript MIME type",
]

export function isStaleChunkError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? "")
  return CHUNK_ERROR_PATTERNS.some(pattern => message.includes(pattern))
}

// Recarrega a página, mas no máximo uma vez a cada 10s, para não entrar em
// loop se o problema for outro (servidor fora do ar, por exemplo).
export function reloadForNewVersion() {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0)
    if (Date.now() - last < RELOAD_WINDOW_MS) return false
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    // sessionStorage indisponível (modo privado antigo): recarrega assim mesmo
  }
  window.location.reload()
  return true
}

export function listenForStaleChunks() {
  window.addEventListener("vite:preloadError", event => {
    if (reloadForNewVersion()) event.preventDefault()
  })
  window.addEventListener("unhandledrejection", event => {
    if (isStaleChunkError(event.reason)) reloadForNewVersion()
  })
}
