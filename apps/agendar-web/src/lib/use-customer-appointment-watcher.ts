import React from "react"
import { toast } from "sonner"
import {
  GetCustomerInfoByPhone,
  type GetCustomerInfoByPhoneResponse,
} from "@/http/customers/get-customer-info-by-phone"
import { showAlert } from "@/lib/browser-alerts"
import type { SavedCustomer } from "@/lib/customer-session"

const POLL_MS = 60_000
type Appointment = GetCustomerInfoByPhoneResponse["appointments"][number]
type Snapshot = Record<string, Appointment["status"]>

const snapshotKey = (slug: string) => `agendar.customer.${slug}.statuses`

function readSnapshot(slug: string): Snapshot | null {
  try {
    const raw = localStorage.getItem(snapshotKey(slug))
    return raw ? (JSON.parse(raw) as Snapshot) : null
  } catch {
    return null
  }
}

function writeSnapshot(slug: string, snapshot: Snapshot) {
  try {
    localStorage.setItem(snapshotKey(slug), JSON.stringify(snapshot))
  } catch {
    // ignora
  }
}

/** O próprio cliente mudou o agendamento (ex.: cancelou): não precisa avisá-lo. */
export function rememberAppointmentStatus(
  slug: string,
  id: string,
  status: Appointment["status"]
) {
  writeSnapshot(slug, { ...(readSnapshot(slug) ?? {}), [id]: status })
}

function when(a: Appointment) {
  const date = new Date(a.date).toLocaleDateString("pt-BR", {
    timeZone: "UTC",
  })
  const time = new Date(a.startTime).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  })
  return `${date} às ${time}`
}

/**
 * Com o cliente identificado e o link aberto, confere os agendamentos dele de
 * tempos em tempos e avisa (toast + notificação do navegador) quando o salão
 * cancela, conclui ou marca um horário novo para ele. Mudanças feitas enquanto
 * a página estava fechada aparecem na próxima vez que ele abrir o link.
 */
export function useCustomerAppointmentWatcher(
  slug: string,
  customer: SavedCustomer | null
) {
  const phone = customer?.phone

  React.useEffect(() => {
    if (!phone) return
    let stopped = false

    async function check() {
      if (document.visibilityState !== "visible") return
      let info: GetCustomerInfoByPhoneResponse
      try {
        info = await GetCustomerInfoByPhone({ slug, phone: phone! })
      } catch {
        return
      }
      if (stopped) return

      const previous = readSnapshot(slug)
      const next: Snapshot = {}
      for (const a of info.appointments) next[a.id] = a.status
      writeSnapshot(slug, next)
      // Primeira vez neste aparelho: só anota.
      if (!previous) return

      for (const a of info.appointments) {
        const before = previous[a.id]
        if (before === a.status) continue

        let title: string | null = null
        if (!before && a.status === "scheduled") title = "Novo agendamento"
        else if (before === "scheduled" && a.status === "canceled")
          title = "Agendamento cancelado pelo estabelecimento"
        else if (before === "scheduled" && a.status === "completed")
          title = "Atendimento concluído. Obrigado pela visita!"
        if (!title) continue

        const body = `${a.serviceName} com ${a.employeeName} · ${when(a)}`
        toast(title, { description: body, duration: 10_000 })
        showAlert(title, body, { tag: `cliente-${a.id}-${a.status}` })
      }
    }

    check()
    const id = window.setInterval(check, POLL_MS)
    document.addEventListener("visibilitychange", check)
    return () => {
      stopped = true
      window.clearInterval(id)
      document.removeEventListener("visibilitychange", check)
    }
  }, [slug, phone])
}
