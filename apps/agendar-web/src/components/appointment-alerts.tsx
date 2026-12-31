import { useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { Bell, BellRing, X } from "lucide-react"
import React from "react"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/hooks/use-auth"
import { APPOINTMENT_CANCELED } from "@/http/appointments/cancel-appointment"
import {
  getRecentAppointments,
  type RecentAppointment,
} from "@/http/appointments/get-recent-appointments"
import {
  askPermission,
  canAskPermission,
  showAlert,
} from "@/lib/browser-alerts"
import { canAccessAny } from "@/lib/employee-permissions"
import {
  enablePanelPush,
  needsHomeScreen,
  webPushSupported,
} from "@/lib/web-push"

const POLL_MS = 20_000
const DISMISS_KEY = "agendar.alerts.ask-dismissed"

function title(forEmployee: boolean) {
  return forEmployee ? "Novo agendamento para você" : "Novo agendamento"
}

function body(a: RecentAppointment, forEmployee: boolean) {
  const who = forEmployee ? "" : ` com ${a.professionalName}`
  return `${a.customerName} · ${a.serviceName}${who} · ${a.when}`
}

/**
 * Fica ligado em todas as telas do painel (dono e profissional), como o aviso
 * de pedidos do PedeA: quando um cliente agenda pelo link, toca um som,
 * mostra a notificação do navegador e deixa uma faixa no topo até alguém
 * fechar, abrir a agenda ou o agendamento ser cancelado ou concluído. O
 * profissional só é avisado dos próprios agendamentos (a API já filtra).
 */
export function AppointmentAlerts() {
  const { role, employee, isAuthenticated } = useAuth()
  const forEmployee = role === "employee"
  // Profissional sem acesso à agenda não recebe avisos.
  const watching =
    isAuthenticated &&
    canAccessAny({ role, employee }, ["minha_agenda", "agenda", "caixa"])
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const known = React.useRef<Set<string> | null>(null)
  const [fresh, setFresh] = React.useState<RecentAppointment[]>([])
  const [askVisible, setAskVisible] = React.useState(
    () =>
      (canAskPermission() || needsHomeScreen()) &&
      !localStorage.getItem(DISMISS_KEY)
  )
  const homeScreenHint = needsHomeScreen()

  // Com permissão dada, este aparelho recebe os avisos mesmo com o painel
  // fechado.
  React.useEffect(() => {
    if (!watching) return
    if (webPushSupported() && Notification.permission === "granted") {
      enablePanelPush().catch(() => {})
    }
  }, [watching])

  const openAgenda = React.useCallback(() => {
    setFresh([])
    navigate({ to: "/app/agenda" })
  }, [navigate])

  const check = React.useCallback(async () => {
    try {
      const list = await getRecentAppointments()
      const scheduled = list.filter(a => a.status === "scheduled")
      // Cancelado ou concluído depois do aviso: sai da faixa.
      const closed = new Set(
        list.filter(a => a.status !== "scheduled").map(a => a.id)
      )
      setFresh(current =>
        current.some(a => closed.has(a.id))
          ? current.filter(a => !closed.has(a.id))
          : current
      )
      // Na primeira consulta só anota o que já existia: avisa o que chegar depois.
      const arrived = known.current
        ? scheduled.filter(a => !known.current!.has(a.id))
        : []
      known.current = new Set([
        ...(known.current ?? []),
        ...list.map(a => a.id),
      ])
      if (arrived.length === 0) return

      const [first] = arrived
      showAlert(
        arrived.length > 1
          ? `${arrived.length} novos agendamentos`
          : title(forEmployee),
        arrived.length > 1
          ? arrived.map(a => `${a.customerName} (${a.when})`).join(" · ")
          : body(first, forEmployee),
        { sound: true, tag: `agendamento-${first.id}`, onClick: openAgenda }
      )
      setFresh(current => [...arrived, ...current].slice(0, 10))
      queryClient.invalidateQueries({ queryKey: ["appointments"] })
    } catch {
      // Sem conexão: tenta de novo na próxima consulta.
    }
  }, [forEmployee, openAgenda, queryClient])

  React.useEffect(() => {
    if (!watching) return
    known.current = null
    check()
    const id = window.setInterval(check, POLL_MS)
    const onVisible = () => {
      if (document.visibilityState === "visible") check()
    }
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener(APPOINTMENT_CANCELED, check)
    return () => {
      window.clearInterval(id)
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener(APPOINTMENT_CANCELED, check)
    }
  }, [watching, check])

  const [first] = fresh

  return (
    <>
      {first && (
        <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-3">
          <div className="pointer-events-auto flex w-full max-w-xl items-center gap-3 rounded-xl bg-orange-600 p-3 text-white shadow-lg">
            <BellRing className="size-5 shrink-0 animate-pulse" />
            <button
              type="button"
              className="flex-1 cursor-pointer text-left"
              onClick={openAgenda}
            >
              <p className="text-sm font-semibold">
                {fresh.length > 1
                  ? `${fresh.length} novos agendamentos`
                  : title(forEmployee)}
              </p>
              <p className="text-xs opacity-90">
                {fresh.length > 1
                  ? "Toque para ver na agenda"
                  : body(first, forEmployee)}
              </p>
            </button>
            <button
              type="button"
              aria-label="Fechar aviso"
              className="cursor-pointer rounded p-1 hover:bg-white/20"
              onClick={() => setFresh([])}
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}

      {askVisible && (
        <div className="fixed bottom-4 left-4 z-40 flex max-w-xs flex-col gap-2 rounded-xl border bg-card p-4 text-card-foreground shadow-lg">
          <div className="flex items-start gap-2">
            <Bell className="mt-0.5 size-4 shrink-0 text-primary" />
            <p className="text-sm">
              {forEmployee
                ? "Receba um aviso no celular quando um cliente agendar com você, mesmo com o app fechado."
                : "Receba um aviso no celular quando um cliente agendar pelo link, mesmo com o app fechado."}
              {homeScreenHint && (
                <span className="mt-1 block text-muted-foreground">
                  No iPhone, toque no menu ☰ do Safari, depois em Compartilhar e
                  em "Adicionar à Tela de Início", e abra o Agendar por lá.
                </span>
              )}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              className="flex-1"
              disabled={homeScreenHint}
              onClick={async () => {
                await askPermission()
                await enablePanelPush().catch(() => false)
                setAskVisible(false)
              }}
            >
              Ativar avisos
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                localStorage.setItem(DISMISS_KEY, "1")
                setAskVisible(false)
              }}
            >
              Agora não
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
