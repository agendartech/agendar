import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { addDays, format, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Package,
  Printer,
  Search,
} from "lucide-react"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MaskInput } from "@/components/ui/mask-input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useEstablishment } from "@/hooks/use-establishment"
import {
  type Appointment,
  getAppointments,
} from "@/http/appointments/get-appointments"
import {
  type CashDay,
  type CashDayTab,
  type CashRegister,
  COUNTED_METHODS,
  type CountedMethod,
  closeCashRegister,
  getCashDay,
  getCashRegister,
  METHOD_LABEL,
  openCashRegister,
} from "@/http/cash-register/cash-register"
import { type CounterPaymentType, payOpenSales } from "@/http/products/sales"
import { getErrorMessage } from "@/lib/error-message"
import { requireArea } from "@/lib/route-guards"
import { inStoreApp, sendToStoreApp } from "@/lib/store-app"
import { cn, convertUnmaskedToCents, formatPriceFromCents } from "@/lib/utils"
import { TabDialog } from "../-components/tab-dialog"

export const Route = createFileRoute("/app/cash-register/")({
  beforeLoad: requireArea("caixa"),
  component: CashRegisterPage,
})

const money = (cents: number) => formatPriceFromCents(String(cents))
const today = () => format(new Date(), "yyyy-MM-dd")
const shift = (day: string, days: number) =>
  format(addDays(parseISO(day), days), "yyyy-MM-dd")
const dayName = (day: string) =>
  day === today()
    ? "Hoje"
    : day === shift(today(), -1)
      ? "Ontem"
      : format(parseISO(day), "EEE, dd/MM", { locale: ptBR })
const dateTime = (iso: string) => format(new Date(iso), "dd/MM HH:mm")
const diffText = (cents: number) =>
  cents === 0
    ? "Conferido"
    : cents > 0
      ? `Sobrou ${money(cents)}`
      : `Faltou ${money(-cents)}`

/**
 * Caixa, como no PedeA: as comandas do dia para receber e fechar, e a
 * abertura e o fechamento do caixa (turno) com a conferência por forma.
 */
function CashRegisterPage() {
  const [tab, setTab] = useState<"tabs" | "register">("tabs")
  const { data: state } = useQuery({
    queryKey: ["cash-register"],
    queryFn: getCashRegister,
  })

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-4 pb-10 md:p-6 lg:max-w-none">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Caixa</h1>
        <p className="text-muted-foreground">
          Receba as comandas do dia e confira o caixa no fim do turno.
        </p>
      </div>

      <Card className="py-3">
        <CardContent className="flex items-center justify-between gap-3 px-4">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">No caixa agora</p>
            <p className="truncate font-semibold text-primary">
              {state?.operatorName ?? "..."}
            </p>
          </div>
          {state && (
            <Badge variant={state.open ? "default" : "secondary"}>
              {state.open
                ? `Aberto desde ${format(new Date(state.open.openedAt), "HH:mm")}`
                : "Caixa fechado"}
            </Badge>
          )}
        </CardContent>
      </Card>

      <Pills
        value={tab}
        onChange={setTab}
        options={[
          { value: "tabs", label: "Comandas" },
          { value: "register", label: "Abrir e fechar o caixa" },
        ]}
      />

      {tab === "tabs" ? <TabsOfTheDay /> : <RegisterPanel />}
    </div>
  )
}

function Pills<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string }[]
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(option => (
        <Button
          key={option.value}
          type="button"
          size="sm"
          variant={value === option.value ? "default" : "outline"}
          aria-pressed={value === option.value}
          className="rounded-full"
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </Button>
      ))}
    </div>
  )
}

type Filter = "open" | "closed" | "canceled" | "all"

function TabsOfTheDay() {
  const [day, setDay] = useState(today)
  const [filter, setFilter] = useState<Filter>("open")
  const [search, setSearch] = useState("")
  const queryClient = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ["cash-day", day],
    queryFn: () => getCashDay(day),
    refetchInterval: 15_000,
  })
  // Agendamentos em aberto do dia: abrem a comanda do cliente.
  const { data: scheduled } = useQuery({
    queryKey: ["cash-day-scheduled", day],
    queryFn: () =>
      getAppointments({
        startDate: day,
        endDate: day,
        status: "scheduled",
        perPage: 500,
      }),
  })
  const firstOpenAppointment = useMemo(() => {
    const map = new Map<string, Appointment>()
    for (const appointment of scheduled?.appointments ?? []) {
      if (!map.has(appointment.customer.id)) {
        map.set(appointment.customer.id, appointment)
      }
    }
    return map
  }, [scheduled])

  function refresh() {
    queryClient.invalidateQueries({ queryKey: ["cash-day"] })
    queryClient.invalidateQueries({ queryKey: ["cash-day-scheduled"] })
    queryClient.invalidateQueries({ queryKey: ["cash-register"] })
  }

  const list = useMemo(() => {
    const term = search.trim().toLowerCase()
    return (data?.tabs ?? [])
      .filter(tab => filter === "all" || tab.status === filter)
      .filter(
        tab =>
          !term ||
          (tab.customer?.name ?? "venda no balcão")
            .toLowerCase()
            .includes(term) ||
          (tab.customer?.phoneNumber ?? "").includes(
            term.replace(/\D/g, "") || "~"
          )
      )
  }, [data, filter, search])

  const openCount = data?.tabs.filter(tab => tab.status === "open").length

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          className="flex-1"
          onClick={() => setDay(shift(day, -1))}
        >
          <ChevronLeft className="size-4" /> Dia anterior
        </Button>
        <span className="min-w-24 text-center text-sm font-semibold capitalize">
          {dayName(day)}
        </span>
        <Button
          variant="outline"
          className="flex-1"
          disabled={day >= today()}
          onClick={() => setDay(shift(day, 1))}
        >
          Próximo dia <ChevronRight className="size-4" />
        </Button>
      </div>

      {data && <Summary summary={data.summary} />}

      <Pills
        value={filter}
        onChange={setFilter}
        options={[
          {
            value: "open",
            label:
              openCount === undefined ? "Abertas" : `Abertas (${openCount})`,
          },
          { value: "closed", label: "Fechadas" },
          { value: "canceled", label: "Canceladas" },
          { value: "all", label: "Todas" },
        ]}
      />

      <div className="relative">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder="Buscar pelo nome ou celular do cliente"
          value={search}
          onChange={event => setSearch(event.target.value)}
        />
      </div>

      {isLoading && (
        <div className="flex justify-center py-6">
          <Loader2 className="size-6 animate-spin" />
        </div>
      )}
      {data && list.length === 0 && (
        <p className="py-4 text-center text-sm text-muted-foreground">
          {filter === "open"
            ? "Nenhuma comanda aberta. Tudo recebido!"
            : "Nenhuma comanda aqui."}
        </p>
      )}
      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0 xl:grid-cols-3">
        {list.map(tab => (
          <TabCard
            key={tab.key}
            tab={tab}
            day={day}
            appointment={
              tab.customer
                ? firstOpenAppointment.get(tab.customer.id)
                : undefined
            }
            onChange={refresh}
          />
        ))}
      </div>
    </div>
  )
}

function Summary({ summary }: { summary: CashDay["summary"] }) {
  const methods = Object.entries(summary.byMethod)
  return (
    <Card className="py-4">
      <CardContent className="space-y-3 px-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">A receber</p>
            <p className="truncate text-xl font-bold">
              {money(summary.toReceive.totalCents)}
            </p>
            <p className="text-xs text-muted-foreground">
              {summary.toReceive.count}{" "}
              {summary.toReceive.count === 1
                ? "comanda aberta"
                : "comandas abertas"}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Recebido no dia</p>
            <p className="truncate text-xl font-bold text-green-600">
              {money(summary.received.totalCents)}
            </p>
            <p className="text-xs text-muted-foreground">
              {summary.received.count}{" "}
              {summary.received.count === 1 ? "cliente" : "clientes"}
            </p>
          </div>
        </div>
        {methods.length > 0 && (
          <ul className="space-y-1 border-t pt-3 text-sm">
            {methods.map(([method, value]) => (
              <li key={method} className="flex justify-between gap-2">
                <span>
                  {METHOD_LABEL[method] ?? method} ({value.count})
                </span>
                <span className="font-semibold">{money(value.totalCents)}</span>
              </li>
            ))}
          </ul>
        )}
        {summary.canceled > 0 && (
          <p className="text-xs text-muted-foreground">
            {summary.canceled}{" "}
            {summary.canceled === 1
              ? "atendimento cancelado"
              : "atendimentos cancelados"}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

const STATUS_LABEL = {
  open: "Aberta",
  closed: "Fechada",
  canceled: "Cancelada",
} as const

function TabCard({
  tab,
  day,
  appointment,
  onChange,
}: {
  tab: CashDayTab
  day: string
  appointment?: Appointment
  onChange: () => void
}) {
  const openProducts = tab.items.filter(
    item => item.kind === "product" && item.status === "open"
  )
  return (
    <Card className={cn("py-3", tab.status === "open" && "border-primary/50")}>
      <CardContent className="space-y-2 px-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-semibold">
              {tab.customer?.name ?? "Venda no balcão"}
            </p>
            {tab.firstTime && (
              <p className="text-xs text-muted-foreground">
                Desde {format(new Date(tab.firstTime), "HH:mm")}
              </p>
            )}
          </div>
          <Badge
            variant={
              tab.status === "open"
                ? "default"
                : tab.status === "canceled"
                  ? "destructive"
                  : "secondary"
            }
          >
            {STATUS_LABEL[tab.status]}
          </Badge>
        </div>

        <ul className="space-y-1 text-sm">
          {tab.items.map(item => (
            <li
              key={item.id}
              className={cn(
                "flex items-start justify-between gap-2",
                item.status === "canceled" &&
                  "text-muted-foreground line-through"
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 break-words">
                  {item.kind === "product" && (
                    <Package className="size-3.5 shrink-0" />
                  )}
                  {item.name}
                </span>
                {item.time && (
                  <span className="block text-xs text-muted-foreground">
                    {format(new Date(item.time), "HH:mm")} ·{" "}
                    {item.professionalName}
                    {item.package && " · 📦 pacote"}
                  </span>
                )}
              </span>
              <span className="whitespace-nowrap text-right">
                {money(item.amountCents)}
                <span className="block text-xs text-muted-foreground">
                  {item.status === "open"
                    ? "a receber"
                    : item.status === "canceled"
                      ? "cancelado"
                      : paymentLabel(item.paymentType)}
                </span>
              </span>
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-between gap-2 border-t pt-2">
          <span className="font-semibold">Total {money(tab.totalCents)}</span>
          {tab.status === "open" && appointment && (
            <TabDialog data={appointment} onSuccess={onChange} />
          )}
        </div>
        {tab.status === "open" &&
          !appointment &&
          tab.customer &&
          openProducts.length > 0 && (
            <ReceiveProducts
              customerId={tab.customer.id}
              day={day}
              onDone={onChange}
            />
          )}
      </CardContent>
    </Card>
  )
}

function paymentLabel(type: string | null) {
  if (!type) return "pago"
  if (type === "package") return "pacote"
  if (type === "loyalty") return "fidelidade"
  if (type === "subscription") return "assinatura"
  return METHOD_LABEL[type] ?? type
}

const COUNTER_METHODS: CounterPaymentType[] = [
  "pix",
  "cash",
  "debit_card",
  "credit_card",
  "other",
]

/** Comanda só com produtos (sem atendimento aberto): recebe no balcão. */
function ReceiveProducts({
  customerId,
  day,
  onDone,
}: {
  customerId: string
  day: string
  onDone: () => void
}) {
  const [method, setMethod] = useState<CounterPaymentType>("pix")
  const pay = useMutation({
    mutationFn: () =>
      payOpenSales({ customerId, paymentType: method, date: day }),
    onSuccess: () => {
      toast.success("Comanda recebida!")
      onDone()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })
  return (
    <div className="flex gap-2">
      <Select
        value={method}
        onValueChange={value => setMethod(value as CounterPaymentType)}
      >
        <SelectTrigger className="flex-1" aria-label="Forma de pagamento">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {COUNTER_METHODS.map(option => (
            <SelectItem key={option} value={option}>
              {METHOD_LABEL[option]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button disabled={pay.isPending} onClick={() => pay.mutate()}>
        {pay.isPending && <Loader2 className="size-4 animate-spin" />}
        Receber
      </Button>
    </div>
  )
}

function RegisterPanel() {
  const queryClient = useQueryClient()
  const { establishment } = useEstablishment()
  const [lastClosed, setLastClosed] = useState<CashRegister | null>(null)
  const { data: state, isLoading } = useQuery({
    queryKey: ["cash-register"],
    queryFn: getCashRegister,
    refetchInterval: 15_000,
  })
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["cash-register"] })
  const print = (register: CashRegister) =>
    printClosing(register, establishment?.name, state?.operatorName)

  if (isLoading || !state) {
    return (
      <div className="flex justify-center py-6">
        <Loader2 className="size-6 animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {lastClosed && (
        <ClosingCard
          register={lastClosed}
          title="Caixa fechado"
          onPrint={print}
        />
      )}
      {state.open ? (
        <OpenRegister
          register={state.open}
          onClosed={register => {
            setLastClosed(register)
            refresh()
          }}
        />
      ) : (
        <OpenForm
          operatorName={state.operatorName}
          onOpened={() => {
            setLastClosed(null)
            refresh()
          }}
        />
      )}

      {state.closings.filter(c => c.id !== lastClosed?.id).length > 0 && (
        <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0 xl:grid-cols-3">
          <h2 className="font-semibold lg:col-span-full">
            Fechamentos anteriores
          </h2>
          {state.closings
            .filter(c => c.id !== lastClosed?.id)
            .map(register => (
              <ClosingCard
                key={register.id}
                register={register}
                onPrint={print}
              />
            ))}
        </div>
      )}
    </div>
  )
}

function OpenForm({
  operatorName,
  onOpened,
}: {
  operatorName: string
  onOpened: () => void
}) {
  const [opening, setOpening] = useState("")
  const open = useMutation({
    mutationFn: () => openCashRegister(Number(convertUnmaskedToCents(opening))),
    onSuccess: () => {
      toast.success("Caixa aberto")
      setOpening("")
      onOpened()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })
  return (
    <Card className="py-4">
      <CardContent className="space-y-3 px-4">
        <p className="font-semibold">O caixa está fechado</p>
        <p className="text-sm text-muted-foreground">
          Abra o caixa no começo do turno com o dinheiro que fica na gaveta para
          troco. Tudo o que for recebido a partir de agora entra neste caixa.
        </p>
        <p className="text-sm">
          O caixa será aberto em nome de{" "}
          <span className="font-semibold">{operatorName}</span>.
        </p>
        <div className="space-y-1">
          <Label htmlFor="cash-opening">Fundo de troco</Label>
          <MaskInput
            id="cash-opening"
            mask="currency"
            currency="BRL"
            locale="pt-BR"
            inputMode="decimal"
            placeholder="R$ 0,00"
            value={opening}
            onValueChange={(_masked, unmasked) => setOpening(unmasked)}
          />
        </div>
        <Button
          className="w-full"
          disabled={open.isPending}
          onClick={() => open.mutate()}
        >
          {open.isPending && <Loader2 className="size-4 animate-spin" />}
          Abrir caixa
        </Button>
      </CardContent>
    </Card>
  )
}

function OpenRegister({
  register,
  onClosed,
}: {
  register: CashRegister
  onClosed: (register: CashRegister) => void
}) {
  const expected = register.expected
  const [closing, setClosing] = useState(false)
  const [counted, setCounted] = useState<Record<CountedMethod, string>>({
    cash: "",
    debit_card: "",
    credit_card: "",
    pix: "",
  })
  const [note, setNote] = useState("")
  const values = Object.fromEntries(
    COUNTED_METHODS.map(method => [
      method,
      counted[method] ? Number(convertUnmaskedToCents(counted[method])) : null,
    ])
  ) as Record<CountedMethod, number | null>

  const close = useMutation({
    mutationFn: () =>
      closeCashRegister({
        counted: { ...values, cash: values.cash ?? 0 },
        note: note.trim() || undefined,
      }),
    onSuccess: register => {
      toast.success("Caixa fechado")
      onClosed(register)
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  return (
    <Card className="border-green-600/50 py-4">
      <CardContent className="space-y-3 px-4">
        <div className="flex items-baseline justify-between gap-2">
          <p className="font-semibold text-green-700">Caixa aberto</p>
          <p className="text-xs text-muted-foreground">
            desde {dateTime(register.openedAt)}
          </p>
        </div>
        <p className="text-sm text-muted-foreground">
          Aberto por {register.openedByName} · Fundo de troco{" "}
          {money(register.openingCents)} · {expected.receipts}{" "}
          {expected.receipts === 1 ? "recebimento" : "recebimentos"} (
          {money(expected.salesCents)})
        </p>

        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_auto] gap-2 text-xs font-medium text-muted-foreground sm:grid-cols-[1fr_auto_8rem_7rem]">
            <span>Forma</span>
            <span className="text-right">Esperado</span>
            {closing && (
              <>
                <span className="hidden sm:block">Contado</span>
                <span className="hidden text-right sm:block">Diferença</span>
              </>
            )}
          </div>
          {COUNTED_METHODS.map(method => {
            const value = values[method]
            const diff = value === null ? null : value - expected[method]
            return (
              <div
                key={method}
                className="grid grid-cols-[1fr_auto] items-center gap-2 text-sm sm:grid-cols-[1fr_auto_8rem_7rem]"
              >
                <span>
                  {METHOD_LABEL[method]}
                  {method === "cash" && (
                    <span className="block text-xs text-muted-foreground">
                      com o fundo{closing && ", obrigatório"}
                    </span>
                  )}
                </span>
                <span className="text-right font-semibold">
                  {money(expected[method])}
                </span>
                {closing && (
                  <>
                    <MaskInput
                      aria-label={`Contado em ${METHOD_LABEL[method]}`}
                      className="col-span-1"
                      mask="currency"
                      currency="BRL"
                      locale="pt-BR"
                      inputMode="decimal"
                      placeholder="R$ 0,00"
                      value={counted[method]}
                      onValueChange={(_masked, unmasked) =>
                        setCounted(current => ({
                          ...current,
                          [method]: unmasked,
                        }))
                      }
                    />
                    <span
                      className={cn(
                        "text-right text-xs font-semibold",
                        diff !== null && diff < 0 && "text-red-600",
                        diff !== null && diff > 0 && "text-amber-600",
                        diff === 0 && "text-green-600"
                      )}
                    >
                      {diff === null ? "—" : diffText(diff)}
                    </span>
                  </>
                )}
              </div>
            )
          })}
          {expected.other > 0 && (
            <p className="text-xs text-muted-foreground">
              Outro: {money(expected.other)} (não conferido)
            </p>
          )}
        </div>

        {closing ? (
          <>
            <div className="space-y-1">
              <Label htmlFor="cash-note">Observação (opcional)</Label>
              <Textarea
                id="cash-note"
                placeholder="Ex.: troco que faltou, sangria..."
                value={note}
                onChange={event => setNote(event.target.value)}
              />
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setClosing(false)}>
                Voltar
              </Button>
              <Button
                className="flex-1"
                disabled={values.cash === null || close.isPending}
                onClick={() => close.mutate()}
              >
                {close.isPending && <Loader2 className="size-4 animate-spin" />}
                Confirmar fechamento
              </Button>
            </div>
            {values.cash === null && (
              <p className="text-xs text-muted-foreground">
                Conte o dinheiro da gaveta (com o fundo de troco) para fechar.
              </p>
            )}
          </>
        ) : (
          <Button className="w-full" onClick={() => setClosing(true)}>
            Fechar caixa
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

function ClosingCard({
  register,
  title,
  onPrint,
}: {
  register: CashRegister
  title?: string
  onPrint: (register: CashRegister) => void
}) {
  const total = register.difference?.totalCents ?? 0
  return (
    <Card className="py-4">
      <CardContent className="space-y-2 px-4 text-sm">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold">{title ?? "Fechamento"}</p>
            <p className="text-xs text-muted-foreground">
              {dateTime(register.openedAt)} até{" "}
              {register.closedAt && dateTime(register.closedAt)}
            </p>
            <p className="text-xs text-muted-foreground">
              Abriu {register.openedByName} · Fechou {register.closedByName}
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => onPrint(register)}>
            <Printer className="size-4" /> Imprimir
          </Button>
        </div>
        <ul className="space-y-1">
          {COUNTED_METHODS.map(method => {
            const counted = register.counted?.[method] ?? null
            const diff = register.difference?.byMethod[method] ?? null
            return (
              <li key={method} className="flex justify-between gap-2">
                <span>{METHOD_LABEL[method]}</span>
                <span className="text-right">
                  {money(register.expected[method])}
                  {counted !== null && (
                    <span
                      className={cn(
                        "ml-2 text-xs",
                        diff !== null && diff < 0 && "text-red-600",
                        diff !== null && diff > 0 && "text-amber-600",
                        diff === 0 && "text-green-600"
                      )}
                    >
                      contado {money(counted)}
                    </span>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
        <p
          className={cn(
            "font-semibold",
            total < 0 && "text-red-600",
            total > 0 && "text-amber-600",
            total === 0 && "text-green-600"
          )}
        >
          {diffText(total)}
        </p>
        {register.note && (
          <p className="text-muted-foreground">Obs.: {register.note}</p>
        )}
      </CardContent>
    </Card>
  )
}

/** Abre o fechamento numa janela pronta para imprimir (ou salvar em PDF). */
function printClosing(
  register: CashRegister,
  storeName?: string,
  operatorName?: string
) {
  const rows = COUNTED_METHODS.map(method => {
    const counted = register.counted?.[method]
    const diff = register.difference?.byMethod[method]
    return `<tr><td>${METHOD_LABEL[method]}</td><td>${money(register.expected[method])}</td><td>${counted == null ? "—" : money(counted)}</td><td>${diff == null ? "—" : diffText(diff)}</td></tr>`
  }).join("")
  const esc = (text: string) =>
    text.replace(/[&<>"]/g, char => `&#${char.charCodeAt(0)};`)
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Fechamento de caixa</title>
<style>body{font-family:system-ui,sans-serif;max-width:360px;margin:16px auto;font-size:13px}h1{font-size:16px;margin:0}table{width:100%;border-collapse:collapse;margin:12px 0}td,th{text-align:left;padding:4px 2px;border-bottom:1px solid #ddd}td:not(:first-child),th:not(:first-child){text-align:right}p{margin:4px 0}</style></head>
<body><h1>${esc(storeName ?? "Fechamento de caixa")}</h1><p>Fechamento de caixa</p>
<p>Aberto: ${dateTime(register.openedAt)} por ${esc(register.openedByName)}</p>
<p>Fechado: ${register.closedAt ? dateTime(register.closedAt) : "—"} por ${esc(register.closedByName ?? "—")}</p>
<p>Fundo de troco: ${money(register.openingCents)} · Recebido: ${money(register.expected.salesCents)} (${register.expected.receipts})</p>
<table><tr><th>Forma</th><th>Esperado</th><th>Contado</th><th>Diferença</th></tr>${rows}</table>
<p><b>${diffText(register.difference?.totalCents ?? 0)}</b></p>
${register.note ? `<p>Obs.: ${esc(register.note)}</p>` : ""}
<p style="margin-top:16px;color:#666">Impresso por ${esc(operatorName ?? "")} em ${format(new Date(), "dd/MM/yyyy HH:mm")}</p>
${inStoreApp ? "" : "<script>window.onload=()=>window.print()</script>"}</body></html>`
  if (inStoreApp) {
    sendToStoreApp({ type: "print", html })
    return
  }
  const win = window.open("", "_blank")
  if (!win) {
    toast.error("Libere as janelas pop-up para imprimir")
    return
  }
  win.document.write(html)
  win.document.close()
}
