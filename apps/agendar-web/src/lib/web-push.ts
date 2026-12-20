import { api } from "@/lib/api-client"

/**
 * Notificações do navegador (Web Push): avisam mesmo com a página fechada.
 * No iPhone só funcionam com o site salvo na tela de início (iOS 16.4+).
 */

export function webPushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  )
}

/** iPhone/iPad fora do app salvo na tela de início: sem Web Push. */
export function needsHomeScreen() {
  if (typeof window === "undefined") return false
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  return ios && !standalone
}

function keyToBytes(base64url: string) {
  const padding = "=".repeat((4 - (base64url.length % 4)) % 4)
  const raw = atob((base64url + padding).replace(/-/g, "+").replace(/_/g, "/"))
  return Uint8Array.from(raw, char => char.charCodeAt(0))
}

/**
 * Pede permissão (se preciso) e inscreve este aparelho. Devolve a inscrição
 * em JSON, ou null se a pessoa não permitiu ou o navegador não suporta.
 */
export async function subscribeThisDevice(): Promise<PushSubscriptionJSON | null> {
  if (!webPushSupported()) return null
  const permission =
    Notification.permission === "default"
      ? await Notification.requestPermission()
      : Notification.permission
  if (permission !== "granted") return null

  const registration = await navigator.serviceWorker.register("/sw.js")
  await navigator.serviceWorker.ready
  const existing = await registration.pushManager.getSubscription()
  if (existing) return existing.toJSON()

  const { data } = await api.get<{ publicKey: string }>("/push/public-key")
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyToBytes(data.publicKey),
  })
  return subscription.toJSON()
}

/** Painel: dono ou profissional logado. */
export async function enablePanelPush() {
  const subscription = await subscribeThisDevice()
  if (!subscription) return false
  await api.post("/push/subscribe", { subscription })
  return true
}

/** Link público: cliente identificado pelo celular. */
export async function enableCustomerPush(
  slug: string,
  phone: string,
  appointmentId?: string
) {
  const subscription = await subscribeThisDevice()
  if (!subscription) return false
  await api.post(`/public/${slug}/push/subscribe`, {
    phone,
    subscription,
    appointmentId,
  })
  return true
}
