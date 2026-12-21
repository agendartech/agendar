import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { pg } from "@/db"
import {
  BRAZIL_STATES,
  normalizeCity,
  toUF,
  type UF,
} from "@/utils/brazil-states"

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

const money = (value: number) => (Math.round(value * 100) / 100).toFixed(2)

function monthsBack(to: string, count: number) {
  const [year, month] = to.split("-").map(Number)
  const months: string[] = []
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(year, month - 1 - i, 1))
    months.push(d.toISOString().slice(0, 7))
  }
  return months
}

const PAYING = "active"
const LATE = ["past_due", "unpaid"]

/**
 * Relatório do negócio do Agendar para o administrador: os clientes do
 * Agendar são os donos de loja (partners) que assinam um plano. Mostra
 * assinantes, receita das assinaturas, planos, cancelamentos e onde estão.
 * Não entra o faturamento das lojas com os clientes delas.
 *
 * Localização: estado/cidade do cadastro do dono.
 */
export async function getAdminOverview(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/reports/overview",
    {
      schema: {
        tags: ["Admin"],
        summary: "Relatório do negócio do Agendar (assinantes e receita)",
        security: [{ bearerAuth: [] }],
        querystring: z.object({
          from: dateString,
          to: dateString,
          state: z.string().length(2).optional(),
          city: z.string().optional(),
        }),
      },
    },
    async request => {
      const { from, to } = request.query
      const stateFilter = toUF(request.query.state)
      const cityFilter = normalizeCity(request.query.city)
      const months = monthsBack(to, 12)
      const today = new Date().toISOString().slice(0, 10)
      const inAWeek = new Date(Date.now() + 7 * 86_400_000)
        .toISOString()
        .slice(0, 10)

      // Todos os planos à venda (os mesmos da página inicial), mesmo sem
      // assinante, para ver quais estão sendo comprados.
      const planRows = await pg<
        {
          id: string
          name: string
          price: string
          intervalMonth: number
          status: string
        }[]
      >`
        select id, name, price, interval_month as "intervalMonth", status
        from plans order by price::numeric`

      const rows = await pg<
        {
          id: string
          name: string
          email: string
          state: string | null
          city: string | null
          createdAt: string
          status: string | null
          periodEnd: string | null
          endedAt: string | null
          updatedAt: string | null
          planId: string | null
          planName: string | null
          price: string | null
          intervalMonth: number | null
          establishments: number
          employees: number
        }[]
      >`
        select p.id, p.name, p.email, p.state, p.city,
          to_char(p.created_at, 'YYYY-MM-DD') as "createdAt",
          s.status,
          to_char(s.current_period_end, 'YYYY-MM-DD') as "periodEnd",
          to_char(s.ended_at, 'YYYY-MM-DD') as "endedAt",
          to_char(s.updated_at, 'YYYY-MM-DD') as "updatedAt",
          pl.id as "planId", pl.name as "planName", pl.price,
          pl.interval_month as "intervalMonth",
          (select count(*)::int from establishments e where e.owner_id = p.id)
            as establishments,
          (select count(*)::int from employees em
            join establishments e on e.id = em.establishment_id
            where e.owner_id = p.id and em.active) as employees
        from partners p
        left join subscriptions s on s.partner_id = p.id
        left join plans pl on pl.id = s.plan_id
        order by p.created_at desc`

      const monthlyPrice = (price: string | null, interval: number | null) =>
        price ? Number(price) / Math.max(1, interval ?? 1) : 0

      const partners = rows.map(row => {
        const uf = toUF(row.state)
        return {
          ...row,
          uf,
          cityName: uf ? normalizeCity(row.city) : null,
          monthly:
            row.status === PAYING
              ? monthlyPrice(row.price, row.intervalMonth)
              : 0,
          // Data do cancelamento: ended_at, ou a última mudança da assinatura.
          canceledOn:
            row.status === "canceled" ? (row.endedAt ?? row.updatedAt) : null,
        }
      })
      type Row = (typeof partners)[number]

      const matches = (p: Row) =>
        (!stateFilter || p.uf === stateFilter) &&
        (!cityFilter || p.cityName === cityFilter)
      const filtered = partners.filter(matches)
      const inPeriod = (date: string | null) =>
        !!date && date >= from && date <= to
      const count = (fn: (p: Row) => boolean) => filtered.filter(fn).length

      // Assinantes e receita.
      const paying = count(p => p.status === PAYING)
      const mrr = filtered.reduce((sum, p) => sum + p.monthly, 0)
      const canceledInPeriod = filtered.filter(p => inPeriod(p.canceledOn))
      const payingAtStart = count(
        p =>
          p.createdAt < from && (p.status === PAYING || inPeriod(p.canceledOn))
      )

      const subscribers = {
        total: filtered.length,
        paying,
        trialing: count(p => p.status === "trialing"),
        late: count(p => !!p.status && LATE.includes(p.status)),
        canceled: count(p => p.status === "canceled"),
        withoutPlan: count(p => !p.status),
        newInPeriod: count(p => inPeriod(p.createdAt)),
        canceledInPeriod: canceledInPeriod.length,
        trialsEndingSoon: count(
          p =>
            p.status === "trialing" &&
            !!p.periodEnd &&
            p.periodEnd >= today &&
            p.periodEnd <= inAWeek
        ),
        churnRate: payingAtStart
          ? Math.round((canceledInPeriod.length / payingAtStart) * 1000) / 10
          : 0,
      }

      const revenue = {
        mrr: money(mrr),
        arr: money(mrr * 12),
        arpa: money(paying ? mrr / paying : 0),
        lostMrr: money(
          canceledInPeriod.reduce(
            (sum, p) => sum + monthlyPrice(p.price, p.intervalMonth),
            0
          )
        ),
      }

      const usage = {
        establishments: filtered.reduce((sum, p) => sum + p.establishments, 0),
        employees: filtered.reduce((sum, p) => sum + p.employees, 0),
      }

      // Planos.
      const plans = new Map<
        string,
        {
          name: string
          price: string
          intervalMonth: number
          paying: number
          trialing: number
          canceled: number
          mrr: number
        }
      >(
        planRows
          .filter(plan => plan.status === "active")
          .map(plan => [
            plan.id,
            {
              name: plan.name,
              price: plan.price,
              intervalMonth: plan.intervalMonth,
              paying: 0,
              trialing: 0,
              canceled: 0,
              mrr: 0,
            },
          ])
      )
      for (const p of filtered) {
        if (!p.planId || !p.planName || !p.price) continue
        const plan = plans.get(p.planId) ?? {
          name: p.planName,
          price: p.price,
          intervalMonth: p.intervalMonth ?? 1,
          paying: 0,
          trialing: 0,
          canceled: 0,
          mrr: 0,
        }
        if (p.status === PAYING) plan.paying += 1
        if (p.status === "canceled") plan.canceled += 1
        if (p.status === "trialing") plan.trialing += 1
        plan.mrr += p.monthly
        plans.set(p.planId, plan)
      }

      // Mapa: todos os estados (sem o filtro, para comparar) e cidades.
      const byState = new Map<UF, { subscribers: number; paying: number }>()
      const byCity = new Map<
        string,
        { uf: UF; city: string; subscribers: number; paying: number }
      >()
      let withoutLocation = 0
      for (const p of partners) {
        if (!p.uf) {
          if (matches(p)) withoutLocation += 1
          continue
        }
        const state = byState.get(p.uf) ?? { subscribers: 0, paying: 0 }
        state.subscribers += 1
        if (p.status === PAYING) state.paying += 1
        byState.set(p.uf, state)

        if (p.cityName && (!stateFilter || p.uf === stateFilter)) {
          const key = `${p.uf}|${p.cityName}`
          const city = byCity.get(key) ?? {
            uf: p.uf,
            city: p.cityName,
            subscribers: 0,
            paying: 0,
          }
          city.subscribers += 1
          if (p.status === PAYING) city.paying += 1
          byCity.set(key, city)
        }
      }

      // 12 meses: novos assinantes e cancelamentos por mês.
      const monthly = new Map(
        months.map(month => [month, { month, newSubscribers: 0, canceled: 0 }])
      )
      for (const p of filtered) {
        const created = monthly.get(p.createdAt.slice(0, 7))
        if (created) created.newSubscribers += 1
        const canceled = p.canceledOn
          ? monthly.get(p.canceledOn.slice(0, 7))
          : undefined
        if (canceled) canceled.canceled += 1
      }

      return {
        period: { from, to },
        filters: { state: stateFilter, city: cityFilter },
        subscribers,
        revenue,
        usage,
        withoutLocation,
        plans: [...plans.values()]
          .sort(
            (a, b) =>
              b.mrr - a.mrr ||
              b.paying - a.paying ||
              b.trialing - a.trialing ||
              Number(a.price) - Number(b.price)
          )
          .map(plan => ({
            ...plan,
            mrr: money(plan.mrr),
            share: mrr ? Math.round((plan.mrr / mrr) * 1000) / 10 : 0,
          })),
        states: (Object.keys(BRAZIL_STATES) as UF[]).map(uf => ({
          uf,
          name: BRAZIL_STATES[uf].name,
          region: BRAZIL_STATES[uf].region,
          subscribers: byState.get(uf)?.subscribers ?? 0,
          paying: byState.get(uf)?.paying ?? 0,
        })),
        cities: [...byCity.values()]
          .sort((a, b) => b.subscribers - a.subscribers || b.paying - a.paying)
          .slice(0, 30),
        monthly: [...monthly.values()],
        recentSubscribers: filtered.slice(0, 10).map(p => ({
          id: p.id,
          name: p.name,
          email: p.email,
          uf: p.uf,
          city: p.cityName,
          createdAt: p.createdAt,
          status: p.status,
          planName: p.planName,
          monthly: money(p.monthly),
          establishments: p.establishments,
          employees: p.employees,
        })),
      }
    }
  )
}
