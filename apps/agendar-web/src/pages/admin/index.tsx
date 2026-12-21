import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { format, startOfMonth, startOfYear, subDays } from "date-fns"
import { ptBR } from "date-fns/locale"
import React from "react"
import { Bar, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts"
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
const ymd = (date: Date) => format(date, "yyyy-MM-dd")

const PRESETS = {
  month: { label: "Este mês", from: () => startOfMonth(new Date()) },
  "30d": { label: "Últimos 30 dias", from: () => subDays(new Date(), 29) },
  "90d": { label: "Últimos 90 dias", from: () => subDays(new Date(), 89) },
  year: { label: "Este ano", from: () => startOfYear(new Date()) },
} as const
type Preset = keyof typeof PRESETS | "custom"

const chartConfig = {
  newCustomers: { label: "Novos clientes", color: "var(--chart-2)" },
  appointments: { label: "Agendamentos", color: "var(--chart-1)" },
  revenue: { label: "Faturamento das lojas", color: "var(--chart-4)" },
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
  const [metric, setMetric] = React.useState<MapMetric>("customers")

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

  const totals = data?.totals
  const saas = data?.saas
  const states = data?.states ?? []
  const cities = data?.cities ?? []
  const stateName = states.find(s => s.uf === state)?.name
  const monthly = (data?.monthly ?? []).map(m => ({
    ...m,
    label: format(new Date(`${m.month}-15`), "MMM/yy", { locale: ptBR }),
    revenue: Number(m.revenue),
  }))

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-bold">Visão geral</h2>
        <p className="text-sm text-muted-foreground">
          Todas as lojas do Agendar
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

      {isLoading || !totals || !saas ? (
        <div className="flex items-center justify-center py-10">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : (
        <>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-muted-foreground">
              Cadastros
            </h3>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi
                label="Clientes cadastrados"
                value={totals.customers.toLocaleString("pt-BR")}
                hint={`+${totals.newCustomers} no período`}
              />
              <Kpi
                label="Lojas"
                value={totals.establishments}
                hint={`${totals.activeEstablishments} ativas · +${totals.newEstablishments} no período`}
              />
              <Kpi label="Profissionais ativos" value={totals.employees} />
              <Kpi
                label="Donos (parceiros)"
                value={saas.partners}
                hint={`${saas.withoutPlan} sem plano`}
              />
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-muted-foreground">
              Faturamento das lojas no período
            </h3>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi
                label="Faturamento total"
                value={formatPrice(totals.revenue)}
                hint={`Serviços ${formatPrice(totals.servicesRevenue)} · Produtos ${formatPrice(totals.productsRevenue)}`}
              />
              <Kpi
                label="Agendamentos"
                value={totals.appointments}
                hint={`${totals.completedAppointments} concluídos · ${totals.canceledAppointments} cancelados`}
              />
              <Kpi
                label="Ticket médio (serviços)"
                value={formatPrice(totals.averageTicket)}
              />
              <Kpi
                label="Taxa de cancelamento"
                value={`${
                  totals.appointments
                    ? Math.round(
                        (totals.canceledAppointments / totals.appointments) *
                          100
                      )
                    : 0
                }%`}
              />
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-muted-foreground">
              Assinaturas do Agendar
            </h3>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi
                label="Receita mensal (MRR)"
                value={formatPrice(saas.mrr)}
                hint="Planos ativos, valor por mês"
              />
              <Kpi label="Assinaturas ativas" value={saas.active} />
              <Kpi label="Em teste grátis" value={saas.trialing} />
              <Kpi
                label="Atrasadas / canceladas"
                value={`${saas.pastDue} / ${saas.canceled}`}
              />
            </div>
          </section>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Mapa por estado</CardTitle>
              <div className="flex rounded-md border p-0.5 text-sm">
                {(
                  [
                    ["customers", "Clientes"],
                    ["establishments", "Lojas"],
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
              {totals.customersWithoutLocation > 0 && (
                <p className="text-xs text-muted-foreground">
                  {totals.customersWithoutLocation} clientes sem estado (nem o
                  da loja) ficam fora do mapa.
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
                      <TableHead className="text-right">Clientes</TableHead>
                      <TableHead className="text-right">Lojas</TableHead>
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
                            {c.customers}
                          </TableCell>
                          <TableCell className="text-right">
                            {c.establishments}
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
                  <ComposedChart data={monthly}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} />
                    <YAxis yAxisId="count" hide />
                    <YAxis yAxisId="money" orientation="right" hide />
                    <ChartTooltip
                      content={
                        <ChartTooltipContent
                          formatter={(value, name) => (
                            <div className="flex w-full justify-between gap-4">
                              <span className="text-muted-foreground">
                                {chartConfig[name as keyof typeof chartConfig]
                                  ?.label ?? name}
                              </span>
                              <span className="font-medium">
                                {name === "revenue"
                                  ? formatPrice(Number(value))
                                  : value}
                              </span>
                            </div>
                          )}
                        />
                      }
                    />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar
                      yAxisId="count"
                      dataKey="newCustomers"
                      fill="var(--color-newCustomers)"
                      radius={3}
                    />
                    <Bar
                      yAxisId="count"
                      dataKey="appointments"
                      fill="var(--color-appointments)"
                      radius={3}
                    />
                    <Line
                      yAxisId="money"
                      dataKey="revenue"
                      stroke="var(--color-revenue)"
                      strokeWidth={2}
                      dot={false}
                    />
                  </ComposedChart>
                </ChartContainer>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Lojas que mais faturaram no período</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Loja</TableHead>
                    <TableHead className="hidden sm:table-cell">
                      Local
                    </TableHead>
                    <TableHead className="hidden text-right sm:table-cell">
                      Clientes
                    </TableHead>
                    <TableHead className="text-right">Agend.</TableHead>
                    <TableHead className="text-right">Faturamento</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.topEstablishments.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="py-6 text-center text-muted-foreground"
                      >
                        Nenhuma loja neste filtro
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.topEstablishments.map(e => (
                      <TableRow key={e.id}>
                        <TableCell className="font-medium">
                          <a
                            href={`/${e.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            className="hover:underline"
                          >
                            {e.name}
                          </a>
                          {!e.active && (
                            <span className="ml-1 text-xs text-muted-foreground">
                              (inativa)
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          {e.city && e.uf
                            ? `${e.city}, ${e.uf}`
                            : (e.uf ?? "-")}
                        </TableCell>
                        <TableCell className="hidden text-right sm:table-cell">
                          {e.customers}
                        </TableCell>
                        <TableCell className="text-right">
                          {e.appointments}
                        </TableCell>
                        <TableCell className="text-right">
                          {formatPrice(e.revenue)}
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
