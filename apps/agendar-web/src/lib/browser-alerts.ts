import { inStoreApp } from "@/lib/store-app"

/**
 * Avisos enquanto a página está aberta (mesma ideia do PedeA): notificação do
 * sistema, se a pessoa permitir, e um "plim-plim" para chamar a atenção de
 * quem está no balcão. Usado no painel (agendamento novo) e no link do
 * cliente (mudança no agendamento).
 */

export function notificationsSupported() {
  return (
    typeof window !== "undefined" && !inStoreApp && "Notification" in window
  )
}

/** A pessoa ainda não respondeu se aceita notificações. */
export function canAskPermission() {
  return notificationsSupported() && Notification.permission === "default"
}

export async function askPermission() {
  prepareSound()
  if (notificationsSupported()) await Notification.requestPermission()
}

export function showAlert(
  title: string,
  body: string,
  options: { sound?: boolean; tag?: string; onClick?: () => void } = {}
) {
  if (notificationsSupported() && Notification.permission === "granted") {
    try {
      const notification = new Notification(title, {
        body,
        tag: options.tag ?? `${title}|${body}`,
        icon: "/agendar-logo.png",
      })
      notification.onclick = () => {
        window.focus()
        options.onClick?.()
        notification.close()
      }
    } catch {
      // Alguns navegadores de celular só mostram notificação pelo service
      // worker: o som e a faixa na tela bastam.
    }
  }
  if (options.sound) playSound()
  else if ("vibrate" in navigator) navigator.vibrate?.([0, 300, 150, 300])
}

// ---------- Som ----------

let audio: AudioContext | null = null

/** O navegador só deixa tocar som depois que a pessoa toca na página. */
function prepareSound() {
  if (typeof window === "undefined") return
  const Context =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext
  if (!Context) return
  audio ??= new Context()
  if (audio.state === "suspended") audio.resume().catch(() => {})
}

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", prepareSound, { passive: true })
  window.addEventListener("keydown", prepareSound)
}

/** "Plim-plim" curto, tocado três vezes. */
export function playSound() {
  if (!audio || audio.state !== "running") return
  const start = audio.currentTime
  for (let round = 0; round < 3; round++) {
    for (const [i, freq] of [880, 1320].entries()) {
      const t = start + round * 0.7 + i * 0.18
      const osc = audio.createOscillator()
      const volume = audio.createGain()
      osc.type = "sine"
      osc.frequency.value = freq
      volume.gain.setValueAtTime(0.0001, t)
      volume.gain.exponentialRampToValueAtTime(0.4, t + 0.02)
      volume.gain.exponentialRampToValueAtTime(0.0001, t + 0.35)
      osc.connect(volume).connect(audio.destination)
      osc.start(t)
      osc.stop(t + 0.4)
    }
  }
}
