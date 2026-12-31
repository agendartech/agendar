import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { format, startOfMonth, startOfYear, subDays } from "date-fns"
import { ptBR } from "date-fns/locale"
import React from "react"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { getAdminOverview } from "@/http/admin/get-overview"
import { requireAdminAuth } from "@/lib/admin-route-guards"
import { cn, formatPrice } from "@/lib/utils"
import { BrazilTileMap, type MapMetric } from "./-components/brazil-tile-map"

export const Route = createFileRoute("/admin/")({
  beforeLoad: requireAdminAuth,
  component: AdminOverviewPage,
})

const ALL = "__all__"

const STATUS: Record<string, string> = {
  active: "Pagante",
  trialing: "Teste grátis",
  past_due: "Em atraso",
  unpaid: "Não pago",
  canceled: "Cancelado",
  incomplete: "Incompleto",
  incomplete_expired: "Expirado",
  paused: "Pausado",
}
const ymd = (date: Date) => format(date, "yyyy-MM-dd")

const PRESETS = {
  month: { label: "Este mês", from: () => startOfMonth(new Date()) },
  "30d": { label: "Últimos 30 dias", from: () => subDays(new Date(), 29) },
  "90d": { label: "Últimos 90 dias", from: () => subDays(new Date(), 89) },
  year: { label: "Este ano", from: () => startOfYear(new Date()) },
} as const
type Preset = keyof typeof PRESETS | "custom"

const chartConfig = {
  newSubscribers: { label: "Novos assinantes", color: "var(--chart-2)" },
  canceled: { label: "Cancelamentos", color: "var(--chart-1)" },
} satisfies ChartConfig

function Kpi({
  label,
  value,
  hint,
}: {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
}) {
  return (
    <Card className="gap-1 py-4">
      <CardContent className="px-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-bold sm:text-2xl">{value}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  )
}

function AdminOverviewPage() {
  const [preset, setPreset] = React.useState<Preset>("month")
  const [from, setFrom] = React.useState(() => ymd(startOfMonth(new Date())))
  const [to, setTo] = React.useState(() => ymd(new Date()))
  const [state, setState] = React.useState<string | null>(null)
  const [city, setCity] = React.useState<string | null>(null)
  const [metric, setMetric] = React.useState<MapMetric>("subscribers")

  function choosePreset(value: Preset) {
    setPreset(value)
    if (value === "custom") return
    setFrom(ymd(PRESETS[value].from()))
    setTo(ymd(new Date()))
  }

  function chooseState(uf: string | null) {
    setState(uf)
    setCity(null)
  }

  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin", "overview", from, to, state, city],
    queryFn: () =>
      getAdminOverview({
        from,
        to,
        state: state ?? undefined,
        city: city ?? undefined,
      }),
    placeholderData: keepPreviousData,
    enabled: from <= to,
  })

  const subs = data?.subscribers
  const revenue = data?.revenue
  const states = data?.states ?? []
  const cities = data?.cities ?? []
  const stateName = states.find(s => s.uf === state)?.name
  const monthly = (data?.monthly ?? []).map(m => ({
    ...m,
    label: format(new Date(`${m.month}-15`), "MMM/yy", { locale: ptBR }),
  }))

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-bold">Visão geral</h2>
        <p className="text-sm text-muted-foreground">
          Assinantes e receita do Agendar
          {stateName ? ` em ${city ? `${city}, ` : ""}${stateName}` : ""}.
        </p>
      </div>

      <Card className="py-4">
        <CardContent className="grid gap-3 px-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Período</p>
            <Select
              value={preset}
              onValueChange={v => choosePreset(v as Preset)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(PRESETS).map(([key, { label }]) => (
                  <SelectItem key={key} value={key}>
                    {label}
                  </SelectItem>
                ))}
                <SelectItem value="custom">Escolher datas</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label
                htmlFor="admin-from"
                className="text-xs text-muted-foreground"
              >
                De
              </label>
              <Input
                id="admin-from"
                type="date"
                value={from}
                max={to}
                onChange={e => {
                  setPreset("custom")
                  setFrom(e.target.value)
                }}
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="admin-to"
                className="text-xs text-muted-foreground"
              >
                Até
              </label>
              <Input
                id="admin-to"
                type="date"
                value={to}
                min={from}
                onChange={e => {
                  setPreset("custom")
                  setTo(e.target.value)
                }}
              />
            </div>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Estado</p>
            <Select
              value={state ?? ALL}
              onValueChange={v => chooseState(v === ALL ? null : v)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todos os estados</SelectItem>
                {[...states]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map(s => (
                    <SelectItem key={s.uf} value={s.uf}>
                      {s.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Cidade</p>
            <Select
              value={city ?? ALL}
              onValueChange={v => setCity(v === ALL ? null : v)}
              disabled={!state}
            >
              <SelectTrigger className="w-full">
                <SelectValue
                  placeholder={state ? "Todas" : "Escolha o estado"}
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>
                  {state ? "Todas as cidades" : "Escolha o estado"}
                </SelectItem>
                {cities
                  .filter(c => c.uf === state)
                  .sort((a, b) => a.city.localeCompare(b.city))
                  .map(c => (
                    <SelectItem key={c.city} value={c.city}>
                      {c.city}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {isError && (
        <p className="text-sm text-destructive">
          Não foi possível carregar o relatório.
        </p>
      )}

      {isLoading || !data || !subs || !revenue ? (
        <div className="flex items-center justify-center py-10">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : (
        <>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-muted-foreground">
              Receita do Agendar
            </h3>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi
                label="Receita mensal (MRR)"
                value={formatPrice(revenue.mrr)}
                hint="Soma das assinaturas pagas, por mês"
              />
              <Kpi
                label="Receita anual (ARR)"
                value={formatPrice(revenue.arr)}
                hint="MRR × 12"
              />
              <Kpi
                label="Ticket médio por assinante"
                value={formatPrice(revenue.arpa)}
                hint="Por mês"
              />
              <Kpi
                label="Receita perdida no período"
                value={formatPrice(revenue.lostMrr)}
                hint="Por mês, dos cancelamentos"
              />
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-muted-foreground">
              Assinantes (donos de loja)
            </h3>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi
                label="Pagantes"
                value={subs.paying}
                hint={`${subs.total} cadastrados no total`}
              />
              <Kpi
                label="Em teste grátis"
                value={subs.trialing}
                hint={
                  subs.trialsEndingSoon
                    ? `${subs.trialsEndingSoon} acabam em até 7 dias`
                    : "Nenhum acaba nos próximos 7 dias"
                }
              />
              <Kpi
                label="Novos no período"
                value={`+${subs.newInPeriod}`}
                hint={`${subs.withoutPlan} sem plano escolhido`}
              />
              <Kpi
                label="Cancelamentos no período"
                value={subs.canceledInPeriod}
                hint={`Churn ${subs.churnRate.toLocaleString("pt-BR")}% · ${subs.late} em atraso`}
              />
            </div>
          </section>

          <Card>
            <CardHeader>
              <CardTitle>Planos</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Plano</TableHead>
                    <TableHead className="text-right">Pagantes</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">
                      Em teste
                    </TableHead>
                    <TableHead className="hidden text-right sm:table-cell">
                      Cancelados
                    </TableHead>
                    <TableHead className="text-right">Receita/mês</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.plans.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="py-6 text-center text-muted-foreground"
                      >
                        Nenhum plano cadastrado
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.plans.map(plan => (
                      <TableRow key={`${plan.name}-${plan.intervalMonth}`}>
                        <TableCell>
                          <div className="font-medium">{plan.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {formatPrice(plan.price)}
                            {plan.intervalMonth === 1
                              ? "/mês"
                              : plan.intervalMonth === 12
                                ? "/ano"
                                : ` a cada ${plan.intervalMonth} meses`}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          {plan.paying}
                        </TableCell>
                        <TableCell className="hidden text-right sm:table-cell">
                          {plan.trialing}
                        </TableCell>
                        <TableCell className="hidden text-right sm:table-cell">
                          {plan.canceled}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="font-medium">
                            {formatPrice(plan.mrr)}
                          </div>
                          <div className="ml-auto mt-1 h-1.5 w-20 rounded-full bg-muted">
                            <div
                              className="h-1.5 rounded-full bg-primary"
                              style={{ width: `${plan.share}%` }}
                            />
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {plan.share.toLocaleString("pt-BR")}% da receita
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Assinantes por estado</CardTitle>
              <div className="flex rounded-md border p-0.5 text-sm">
                {(
                  [
                    ["subscribers", "Todos"],
                    ["paying", "Pagantes"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setMetric(value)}
                    className={cn(
                      "rounded px-3 py-1",
                      metric === value
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              <BrazilTileMap
                states={states}
                metric={metric}
                selected={state}
                onSelect={chooseState}
              />
              {data.withoutLocation > 0 && (
                <p className="text-xs text-muted-foreground">
                  {data.withoutLocation} assinantes sem estado no cadastro ficam
                  fora do mapa.
                </p>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="min-w-0">
              <CardHeader>
                <CardTitle>
                  Cidades{stateName ? ` de ${stateName}` : ""}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Cidade</TableHead>
                      <TableHead className="text-right">Assinantes</TableHead>
                      <TableHead className="text-right">Pagantes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cities.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={3}
                          className="py-6 text-center text-muted-foreground"
                        >
                          Sem cidades informadas
                        </TableCell>
                      </TableRow>
                    ) : (
                      cities.slice(0, 15).map(c => (
                        <TableRow
                          key={`${c.uf}-${c.city}`}
                          className="cursor-pointer"
                          onClick={() => {
                            setState(c.uf)
                            setCity(c.city)
                          }}
                        >
                          <TableCell>
                            {c.city}
                            <span className="ml-1 text-xs text-muted-foreground">
                              {c.uf}
                            </span>
                          </TableCell>
                          <TableCell className="text-right">
                            {c.subscribers}
                          </TableCell>
                          <TableCell className="text-right">
                            {c.paying}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            <Card className="min-w-0">
              <CardHeader>
                <CardTitle>Últimos 12 meses</CardTitle>
              </CardHeader>
              <CardContent>
                <ChartContainer config={chartConfig} className="h-64 w-full">
                  <BarChart data={monthly}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} width={24} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar
                      dataKey="newSubscribers"
                      fill="var(--color-newSubscribers)"
                      radius={3}
                    />
                    <Bar
                      dataKey="canceled"
                      fill="var(--color-canceled)"
                      radius={3}
                    />
                  </BarChart>
                </ChartContainer>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Assinantes mais recentes</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Dono / loja</TableHead>
                    <TableHead className="hidden sm:table-cell">
                      Local
                    </TableHead>
                    <TableHead>Plano</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">
                      Profissionais
                    </TableHead>
                    <TableHead className="hidden text-right sm:table-cell">
                      Data da assinatura
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.recentSubscribers.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="py-6 text-center text-muted-foreground"
                      >
                        Nenhum assinante neste filtro
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.recentSubscribers.map(p => (
                      <TableRow key={p.id}>
                        <TableCell className="whitespace-normal">
                          <div className="font-medium">{p.name}</div>
                          <div className="max-w-40 truncate text-xs text-muted-foreground sm:max-w-none">
                            {p.email}
                          </div>
                          <div className="text-xs sm:hidden">
                            Assinou em{" "}
                            {format(
                              new Date(`${p.createdAt}T12:00`),
                              "dd/MM/yyyy"
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          {p.city && p.uf
                            ? `${p.city}, ${p.uf}`
                            : (p.uf ?? "-")}
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <div>{p.planName ?? "Sem plano"}</div>
                          <div className="text-xs text-muted-foreground">
                            {p.status ? (STATUS[p.status] ?? p.status) : "-"}
                          </div>
                        </TableCell>
                        <TableCell className="hidden text-right sm:table-cell">
                          {p.employees}
                        </TableCell>
                        <TableCell className="hidden text-right sm:table-cell">
                          {format(
                            new Date(`${p.createdAt}T12:00`),
                            "dd/MM/yyyy"
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
