import type { UserRole } from "@/http/auth/login"

// O painel do aplicativo é o da web. As mensagens abaixo são as mesmas de
// `apps/agendar-web/src/lib/store-app.ts`: mudou aqui, mude lá.

export const WEB_URL = new URL(process.env.EXPO_PUBLIC_WEB_URL ?? "").origin

/** Vai no fim do user agent; é por ele que a web sabe que está no aplicativo. */
export const APP_USER_AGENT = "AgendarApp/1"

export type PanelMessage =
  | { type: "login-needed" }
  | { type: "sign-out" }
  | { type: "delete-account" }
  | { type: "theme"; dark: boolean }
  | { type: "copy"; text: string }
  | { type: "print"; html: string }
  | { type: "share-file"; name: string; mimeType: string; base64: string }

/** Só aceita mensagem vinda de uma página do Agendar. */
export function readPanelMessage(
  data: string,
  pageUrl: string
): PanelMessage | null {
  if (originOf(pageUrl) !== WEB_URL) return null
  try {
    return JSON.parse(data) as PanelMessage
  } catch {
    return null
  }
}

/**
 * Entrega o login do aplicativo à web, nos mesmos cookies que ela grava
 * (`apps/agendar-web/src/lib/auth.ts`), antes de a página carregar. Roda em
 * todo endereço aberto, por isso confere a origem.
 */
export function sessionScript(token: string, role: UserRole) {
  const cookie = (name: string, value: string) =>
    JSON.stringify(
      `${name}=${encodeURIComponent(value)}; path=/; max-age=2592000; secure; samesite=strict`
    )
  return `if (location.origin === ${JSON.stringify(WEB_URL)}) {
  document.cookie = ${cookie("token", token)};
  document.cookie = ${cookie("role", role)};
}
true;`
}

// Autorização da conta do Mercado Pago: vai e volta dentro do aplicativo.
const MERCADO_PAGO =
  /(^|\.)(mercadopago|mercadolivre|mercadolibre)\.com(\.br)?$/

/** Endereço que abre dentro do aplicativo; o resto vai para fora dele. */
export function opensInside(url: string) {
  if (url === "about:blank") return true
  const parsed = parse(url)
  if (!parsed) return false
  if (parsed.origin === WEB_URL) return true
  return parsed.protocol === "https:" && MERCADO_PAGO.test(parsed.hostname)
}

/**
 * Página da web que não faz parte do painel (planos, checkout, site): as lojas
 * não permitem mostrar no aplicativo. `/login` avisa com "login-needed".
 */
export function leftPanel(url: string) {
  const parsed = parse(url)
  if (parsed?.origin !== WEB_URL) return false
  return !/^\/(app|login)(\/|$)/.test(parsed.pathname)
}

function parse(url: string) {
  try {
    return new URL(url)
  } catch {
    return null
  }
}

function originOf(url: string) {
  return parse(url)?.origin ?? null
}
