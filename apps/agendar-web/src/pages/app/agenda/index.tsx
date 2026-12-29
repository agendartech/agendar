import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import {
  addDays,
  differenceInCalendarDays,
  endOfMonth,
  format,
  isSameDay,
  parseISO,
  startOfMonth,
} from "date-fns"
import { ptBR } from "date-fns/locale"
import {
  CalendarDays,
  CalendarRange,
  Check,
  MessageCircle,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Users,
  X,
} from "lucide-react"
import { parseAsString, useQueryStates } from "nuqs"
import * as React from "react"
import { toast } from "sonner"
import { AreaGate } from "@/components/area-gate"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useAuth } from "@/hooks/use-auth"
import {
  type Appointment,
  getAppointments,
} from "@/http/appointments/get-appointments"
import { setServiceDone } from "@/http/appointments/set-service-done"
import { getEmployees } from "@/http/employees/get-employees"
import { canAccess, canAccessAny } from "@/lib/employee-permissions"
import { requireArea } from "@/lib/route-guards"
import { cn } from "@/lib/utils"
import { SHOW_ALL } from "../-components/appointments-filters"
import { AppointmentsSkeleton } from "../-components/appointments-skeleton"
import { CancelDialog } from "../-components/cancel-dialog"
import { TabDialog } from "../-components/tab-dialog"

const LIVE_REFRESH_MS = 10_000
/** Período máximo de uma consulta, para a lista não ficar enorme. */
const MAX_RANGE_DAYS = 62
/** Valor da lista de profissionais quando não há filtro. */
const ALL_EMPLOYEES = "all"

type StatusFilter = "scheduled" | "completed" | "canceled" | "all"

const STATUS_CHIPS: { value: StatusFilter; label: string }[] = [
  { value: "scheduled", label: "A atender" },
  { value: "completed", label: "✓ Concluídos" },
  { value: "canceled", label: "Cancelados" },
  { value: "all", label: "Todos" },
]

const STATUS_STYLE: Record<
  string,
  { label: string; badge: string; bar: string }
> = {
  scheduled: {
    label: "Agendado",
    badge: "bg-blue-50 text-blue-700",
    bar: "bg-blue-500",
  },
  completed: {
    label: "Concluído",
    badge: "bg-green-50 text-green-700",
    bar: "bg-green-600",
  },
  canceled: {
    label: "Cancelado",
    badge: "bg-red-50 text-red-700",
    bar: "bg-red-400",
  },
}

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
const ymd = (date: Date) => format(date, "yyyy-MM-dd")

/** Selo "Ao vivo" com a hora da última atualização. */
function LiveBadge({ updatedAt }: { updatedAt: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600/10 px-2.5 py-1 text-xs font-semibold text-red-600">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-75" />
        <span className="relative inline-flex size-2 rounded-full bg-red-600" />
      </span>
      Ao vivo
      {updatedAt > 0 && (
        <span className="font-normal text-muted-foreground">
          · {new Date(updatedAt).toLocaleTimeString("pt-BR")}
        </span>
      )}
    </span>
  )
}

export const Route = createFileRoute("/app/agenda/")({
  beforeLoad: requireArea("minha_agenda", "agenda", "caixa"),
  component: () => (
    <AreaGate areas={["minha_agenda", "agenda", "caixa"]}>
      <RouteComponent />
    </AreaGate>
  ),
})

/**
 * Agenda do dia em cartões: faixa de dias, status em botões, profissional em
 * lista (sem valores em R$) e ações no próprio cartão. Os concluídos ficam fora
 * da lista padrão ("A atender") e aparecem no botão "Concluídos". Atualiza
 * sozinha (ao vivo).
 */
function RouteComponent() {
  const queryClient = useQueryClient()
  const { role, employee } = useAuth()
  // Profissional sem "Agenda de todos" nem "Caixa" vê só a própria agenda.
  const isEmployee =
    role === "employee" &&
    !canAccess({ role, employee }, "agenda") &&
    !canAccess({ role, employee }, "caixa")

  const today = ymd(new Date())
  const [filters, setFilters] = useQueryStates({
    day: parseAsString.withDefault(today),
    // Com "to" preenchido a agenda mostra o período de "day" até "to".
    to: parseAsString,
    status: parseAsString.withDefault("scheduled"),
    employeeId: parseAsString,
    q: parseAsString,
  })
  const [searching, setSearching] = React.useState(!!filters.q)
  const [tabFor, setTabFor] = React.useState<Appointment | null>(null)
  const status = filters.status as StatusFilter
  const employeeId = isEmployee ? employee?.id : filters.employeeId
  const isRange = !!filters.to
  const endDay =
    filters.to && filters.to >= filters.day ? filters.to : filters.day

  // Agenda ao vivo: busca o dia todo de novo a cada 10s (e ao voltar para a
  // aba); status, profissional e busca filtram aqui, então as contagens dos
  // botões saem da mesma lista.
  const { data, isLoading, refetch, isFetching, dataUpdatedAt } = useQuery({
    queryKey: [
      "appointments",
      { day: filters.day, to: endDay, employeeId: employeeId ?? null },
    ],
    queryFn: () =>
      getAppointments({
        startDate: filters.day,
        endDate: endDay,
        perPage: SHOW_ALL,
        ...(employeeId && { employeeId }),
      }),
    refetchInterval: LIVE_REFRESH_MS,
    refetchOnWindowFocus: true,
    placeholderData: previous => previous,
  })

  const { data: employees } = useQuery({
    queryKey: ["employees"],
    queryFn: getEmployees,
    enabled: !isEmployee,
  })

  const dayList = React.useMemo(() => {
    const search = filters.q?.trim().toLowerCase()
    return [...(data?.appointments ?? [])]
      .filter(
        a =>
          !search ||
          a.customer.name.toLowerCase().includes(search) ||
          a.customer.phoneNumber?.includes(search.replace(/\D/g, "") || "§")
      )
      .sort((a, b) => a.startTime.localeCompare(b.startTime))
  }, [data, filters.q])

  const counts = {
    scheduled: dayList.filter(a => a.status === "scheduled").length,
    completed: dayList.filter(a => a.status === "completed").length,
    canceled: dayList.filter(a => a.status === "canceled").length,
    all: dayList.length,
  }

  const list =
    status === "all" ? dayList : dayList.filter(a => a.status === status)

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["appointments"] })

  const selectedDay = parseISO(filters.day)
  const days = Array.from({ length: 15 }, (_, i) => addDays(new Date(), i - 2))
  const isToday = !isRange && filters.day === today
  const now = new Date()
  const nowIndex = isToday ? list.findIndex(a => new Date(a.endTime) > now) : -1

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl overflow-x-hidden pb-8 lg:max-w-none">
      <div className="space-y-3 border-b bg-card px-4 pb-3 pt-4 lg:px-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-foreground">Agenda</h1>
            <LiveBadge updatedAt={dataUpdatedAt} />
          </div>
          <div className="flex shrink-0 gap-1.5">
            <Button
              variant="outline"
              size="icon"
              aria-label="Buscar cliente"
              onClick={() => {
                if (searching) setFilters({ q: null })
                setSearching(!searching)
              }}
            >
              {searching ? (
                <X className="size-4" />
              ) : (
                <Search className="size-4" />
              )}
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Atualizar"
              disabled={isFetching}
              onClick={() => refetch()}
            >
              <RefreshCw
                className={cn("size-4", isFetching && "animate-spin")}
              />
            </Button>
          </div>
        </div>

        <Button className="w-full" asChild>
          <Link to="/app/agenda/new" search={{ serviceId: undefined }}>
            <Plus className="size-5" /> Incluir na agenda
          </Link>
        </Button>

        {searching && (
          <Input
            autoFocus
            placeholder="Nome ou celular do cliente"
            value={filters.q ?? ""}
            onChange={event => setFilters({ q: event.target.value || null })}
          />
        )}

        {isRange ? (
          <RangePicker
            from={filters.day}
            to={endDay}
            onChange={(from, to) => setFilters({ day: from, to })}
            onClose={() => setFilters({ to: null })}
          />
        ) : (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {days.map(day => {
              const selected = isSameDay(day, selectedDay)
              const label = isSameDay(day, new Date())
                ? "Hoje"
                : WEEKDAYS[day.getDay()]
              return (
                <button
                  key={ymd(day)}
                  type="button"
                  onClick={() => setFilters({ day: ymd(day) })}
                  className={cn(
                    "flex min-w-13 shrink-0 cursor-pointer flex-col items-center rounded-xl lg:flex-1 border px-2 py-1.5 text-[11px] text-muted-foreground",
                    selected &&
                      "border-primary bg-primary text-primary-foreground/80"
                  )}
                >
                  {label}
                  <span
                    className={cn(
                      "text-lg font-bold leading-tight text-foreground",
                      selected && "text-primary-foreground"
                    )}
                  >
                    {format(day, "dd")}
                  </span>
                </button>
              )
            })}
            <label className="relative flex min-w-13 shrink-0 lg:flex-1 cursor-pointer flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-[11px] text-muted-foreground">
              <CalendarDays className="size-5 text-foreground" />
              Outra
              <input
                type="date"
                aria-label="Escolher outra data"
                className="absolute inset-0 cursor-pointer opacity-0"
                value={filters.day}
                onChange={event =>
                  event.target.value && setFilters({ day: event.target.value })
                }
              />
            </label>
            <button
              type="button"
              onClick={() => setFilters({ to: ymd(addDays(selectedDay, 6)) })}
              className={cn(
                "flex min-w-13 shrink-0 cursor-pointer flex-col items-center justify-center lg:flex-1 rounded-xl border px-2 py-1.5 text-[11px] text-muted-foreground",
                isRange && "border-primary bg-primary/10 text-primary"
              )}
            >
              <CalendarRange className="size-5" />
              Período
            </button>
          </div>
        )}

        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4">
          {STATUS_CHIPS.map(chip => (
            <Chip
              key={chip.value}
              active={status === chip.value}
              onClick={() => setFilters({ status: chip.value })}
            >
              {chip.label} {counts[chip.value]}
            </Chip>
          ))}
        </div>

        {!isEmployee && employees && employees.length > 1 && (
          <Select
            value={filters.employeeId ?? ALL_EMPLOYEES}
            onValueChange={value =>
              setFilters({ employeeId: value === ALL_EMPLOYEES ? null : value })
            }
          >
            <SelectTrigger
              aria-label="Filtrar por profissional"
              className={cn(
                "w-full bg-card data-[size=default]:h-10 lg:w-72",
                filters.employeeId &&
                  "border-primary/40 bg-primary/10 font-semibold text-primary"
              )}
            >
              <SelectValue placeholder="Escolha o profissional" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_EMPLOYEES} className="py-2.5">
                <Users className="size-4" />
                Todos os profissionais
              </SelectItem>
              {employees.map(item => (
                <SelectItem key={item.id} value={item.id} className="py-2.5">
                  <span
                    className="mx-1 size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* No computador, cartões em colunas; as faixas ocupam a linha toda. */}
      <div className="space-y-2.5 px-4 pt-3 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0 lg:px-6 xl:grid-cols-3">
        {isLoading ? (
          <div className="lg:col-span-full">
            <AppointmentsSkeleton />
          </div>
        ) : list.length === 0 ? (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground lg:col-span-full">
            {status === "scheduled"
              ? isRange
                ? "Nenhum atendimento a fazer neste período."
                : "Nenhum atendimento a fazer neste dia."
              : "Nenhum agendamento aqui."}
          </p>
        ) : (
          list.map((appointment, index) => (
            <React.Fragment key={appointment.id}>
              {isRange &&
                (index === 0 ||
                  !isSameDay(
                    parseISO(list[index - 1].startTime),
                    parseISO(appointment.startTime)
                  )) && (
                  <DayHeader
                    date={new Date(appointment.startTime)}
                    count={
                      list.filter(a =>
                        isSameDay(
                          parseISO(a.startTime),
                          parseISO(appointment.startTime)
                        )
                      ).length
                    }
                  />
                )}
              {index === nowIndex && <NowLine />}
              <AppointmentCard
                appointment={appointment}
                past={isToday && new Date(appointment.endTime) <= now}
                onChange={refresh}
                onOpenTab={() => setTabFor(appointment)}
              />
            </React.Fragment>
          ))
        )}
        {isToday && list.length > 0 && nowIndex === -1 && <NowLine />}
      </div>

      {/* Fora dos cartões: excluir um serviço pela comanda tira o cartão da
          lista, e a comanda precisa continuar aberta com os outros. */}
      {tabFor && (
        <TabDialog
          key={tabFor.id}
          data={tabFor}
          onSuccess={refresh}
          onClose={() => setTabFor(null)}
        />
      )}
    </div>
  )
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border bg-card px-3 py-1.5 text-[13px]",
        active && "border-primary/40 bg-primary/10 font-semibold text-primary"
      )}
    >
      {children}
    </button>
  )
}

/** Escolha do período: datas De/Até e atalhos. */
function RangePicker({
  from,
  to,
  onChange,
  onClose,
}: {
  from: string
  to: string
  onChange: (from: string, to: string) => void
  onClose: () => void
}) {
  const now = new Date()
  const set = (nextFrom: string, nextTo: string) => {
    if (!nextFrom || !nextTo) return
    let end = nextTo < nextFrom ? nextFrom : nextTo
    if (
      differenceInCalendarDays(parseISO(end), parseISO(nextFrom)) >
      MAX_RANGE_DAYS
    )
      end = ymd(addDays(parseISO(nextFrom), MAX_RANGE_DAYS))
    onChange(nextFrom, end)
  }
  const presets = [
    { label: "Próx. 7 dias", from: ymd(now), to: ymd(addDays(now, 6)) },
    { label: "Últimos 7 dias", from: ymd(addDays(now, -6)), to: ymd(now) },
    {
      label: "Este mês",
      from: ymd(startOfMonth(now)),
      to: ymd(endOfMonth(now)),
    },
  ]
  return (
    <div className="space-y-2 rounded-xl border bg-background p-3">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <CalendarRange className="size-4" /> Período
        </p>
        <Button variant="ghost" size="sm" onClick={onClose}>
          <X className="size-4" /> Voltar para o dia
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label
          htmlFor="agenda-range-from"
          className="space-y-1 text-xs text-muted-foreground"
        >
          De
          <Input
            id="agenda-range-from"
            type="date"
            value={from}
            onChange={event => set(event.target.value, to)}
          />
        </label>
        <label
          htmlFor="agenda-range-to"
          className="space-y-1 text-xs text-muted-foreground"
        >
          Até
          <Input
            id="agenda-range-to"
            type="date"
            value={to}
            min={from}
            onChange={event => set(from, event.target.value)}
          />
        </label>
      </div>
      <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3">
        {presets.map(preset => (
          <Chip
            key={preset.label}
            active={preset.from === from && preset.to === to}
            onClick={() => set(preset.from, preset.to)}
          >
            {preset.label}
          </Chip>
        ))}
      </div>
    </div>
  )
}

function DayHeader({ date, count }: { date: Date; count: number }) {
  const label = isSameDay(date, new Date())
    ? "Hoje"
    : format(date, "EEEE", { locale: ptBR }).replace(/^./, c => c.toUpperCase())
  return (
    <div className="flex items-baseline justify-between pt-2 text-sm lg:col-span-full">
      <span className="font-semibold">
        {label}, {format(date, "dd/MM")}
      </span>
      <span className="text-xs text-muted-foreground">
        {count} {count === 1 ? "agendamento" : "agendamentos"}
      </span>
    </div>
  )
}

function NowLine() {
  return (
    <div className="flex items-center gap-2 text-[11px] font-semibold text-red-600 lg:col-span-full">
      AGORA · {format(new Date(), "HH:mm")}
      <span className="h-px flex-1 bg-red-600" />
    </div>
  )
}

function AppointmentCard({
  appointment,
  past,
  onChange,
  onOpenTab,
}: {
  appointment: Appointment
  past: boolean
  onChange: () => void
  onOpenTab: () => void
}) {
  const style = STATUS_STYLE[appointment.status] ?? STATUS_STYLE.scheduled
  const start = new Date(appointment.startTime)
  const minutes = Math.round(
    (new Date(appointment.endTime).getTime() - start.getTime()) / 60000
  )
  const { role, employee } = useAuth()
  // O dono libera por profissional; a API confere de novo.
  const canCloseTab = canAccessAny({ role, employee }, [
    "fechar_comanda",
    "caixa",
  ])
  const phone = appointment.customer.phoneNumber?.replace(/\D/g, "")

  return (
    <div
      className={cn(
        "flex overflow-hidden rounded-2xl border bg-card",
        past &&
          appointment.status !== "scheduled" &&
          !appointment.cancellation &&
          "opacity-60"
      )}
    >
      <span className={cn("w-1.5 shrink-0", style.bar)} />
      <div className="min-w-0 flex-1 p-3">
        {/* Horário centralizado na altura do nome, serviço e profissional. */}
        <div className="flex items-center gap-3">
          <div className="flex w-16 shrink-0 flex-col items-center justify-center self-stretch rounded-xl bg-muted/60 py-2 text-center">
            <p className="text-lg font-bold leading-tight">
              {format(start, "HH:mm")}
            </p>
            <p className="text-[11px] text-muted-foreground">{minutes} min</p>
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">
              {appointment.customer.name}
            </p>
            <p className="truncate text-sm text-muted-foreground">
              {appointment.service.name}
              {appointment.package && ` · 📦 ${appointment.package.name}`}
            </p>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5 text-xs">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: appointment.professional.color }}
                />
                <span className="truncate font-bold">
                  {appointment.professional.name}
                </span>
              </span>
              <span
                className={cn(
                  "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                  style.badge
                )}
              >
                {style.label}
              </span>
            </div>
          </div>
        </div>
        {appointment.cancellation && (
          <div className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-900 dark:bg-red-950/40 dark:text-red-200">
            <p>
              Cancelado por <strong>{appointment.cancellation.by}</strong> em{" "}
              {format(
                new Date(appointment.cancellation.at),
                "dd/MM 'às' HH:mm"
              )}
            </p>
            {appointment.cancellation.reason && (
              <p className="break-words">
                Motivo: {appointment.cancellation.reason}
              </p>
            )}
          </div>
        )}
        {appointment.status === "scheduled" &&
          ymd(start) <= ymd(new Date()) && (
            <DoneButton appointment={appointment} onChange={onChange} />
          )}
        {appointment.status === "scheduled" && (
          <div className="mt-1.5 grid grid-cols-[repeat(auto-fit,minmax(0,1fr))] gap-1.5 [&>*]:w-full [&>*]:px-2">
            {canCloseTab && (
              <Button variant="outline" size="sm" onClick={onOpenTab}>
                <Receipt className="size-4" /> Comanda
              </Button>
            )}
            {phone && (
              <Button variant="outline" size="sm" asChild>
                <a
                  href={`https://wa.me/55${phone}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircle className="size-4" /> WhatsApp
                </a>
              </Button>
            )}
            <CancelDialog
              data={appointment}
              onSuccess={() => {
                toast.success("Agendamento cancelado com sucesso!")
                onChange()
              }}
            />
          </div>
        )}
      </div>
    </div>
  )
}

/** "Pronto": marca que o serviço foi feito; a cobrança fica na comanda. */
function DoneButton({
  appointment,
  onChange,
}: {
  appointment: Appointment
  onChange: () => void
}) {
  const doneAt = appointment.serviceDoneAt
  const { mutate, isPending } = useMutation({
    mutationFn: setServiceDone,
    onSuccess: (_data, { done }) => {
      toast.success(
        done
          ? "Serviço pronto! Já está selecionado na comanda."
          : "Marcação de pronto desfeita."
      )
      onChange()
    },
  })
  return (
    <Button
      variant="outline"
      size="sm"
      aria-pressed={!!doneAt}
      disabled={isPending}
      className={cn(
        "mt-3 w-full",
        doneAt
          ? "border-green-600/40 bg-green-600/10 text-green-700 hover:bg-green-600/15 hover:text-green-700 dark:text-green-500"
          : "border-green-600 text-green-700 hover:text-green-700 dark:text-green-500"
      )}
      onClick={() => mutate({ appointmentId: appointment.id, done: !doneAt })}
    >
      <Check className="size-4" />
      {doneAt
        ? `Pronto às ${format(new Date(doneAt), "HH:mm")} · Desfazer`
        : "Marcar como pronto"}
    </Button>
  )
}
