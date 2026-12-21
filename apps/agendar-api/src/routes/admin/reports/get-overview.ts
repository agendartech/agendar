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

/**
 * Relatório geral da plataforma para o administrador do Agendar: números de
 * todas as lojas, com filtro de estado, cidade e período.
 *
 * Localização: a loja usa o estado/cidade do dono (partners). O cliente usa o
 * próprio estado/cidade quando preencheu; senão, o da loja em que está.
 */
export async function getAdminOverview(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/reports/overview",
    {
      schema: {
        tags: ["Admin"],
        summary: "Relatório geral da plataforma",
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
      const firstMonth = `${months[0]}-01`

      const [
        establishmentRows,
        subscriptionRows,
        customerRows,
        employeeRows,
        appointmentRows,
        productRows,
        monthlyAppointmentRows,
        monthlyProductRows,
      ] = await Promise.all([
        pg<
          {
            id: string
            name: string
            slug: string
            active: boolean
            ownerId: string
            createdAt: string
            state: string | null
            city: string | null
          }[]
        >`
          select e.id, e.name, e.slug, e.active, e.owner_id as "ownerId",
            to_char(e.created_at, 'YYYY-MM-DD') as "createdAt", p.state, p.city
          from establishments e join partners p on p.id = e.owner_id`,
        pg<
          {
            partnerId: string
            status: string
            price: string
            intervalMonth: number
            state: string | null
            city: string | null
          }[]
        >`
          select p.id as "partnerId", s.status, pl.price,
            pl.interval_month as "intervalMonth", p.state, p.city
          from partners p
          left join subscriptions s on s.partner_id = p.id
          left join plans pl on pl.id = s.plan_id`,
        pg<
          {
            establishmentId: string
            state: string | null
            city: string | null
            month: string
            total: number
          }[]
        >`
          select establishment_id as "establishmentId", state, city,
            to_char(created_at, 'YYYY-MM-DD') as month, count(*)::int as total
          from customers group by 1, 2, 3, 4`,
        pg<{ establishmentId: string; total: number }[]>`
          select establishment_id as "establishmentId", count(*)::int as total
          from employees where active group by 1`,
        pg<
          {
            establishmentId: string
            total: number
            completed: number
            canceled: number
            revenue: string
            customers: number
          }[]
        >`
          select establishment_id as "establishmentId",
            count(*)::int as total,
            count(*) filter (where status = 'completed')::int as completed,
            count(*) filter (where status = 'canceled')::int as canceled,
            coalesce(sum(payment_amount) filter (where status = 'completed'), 0)
              as revenue,
            count(distinct customer_id)::int as customers
          from appointments where date between ${from} and ${to}
          group by 1`,
        pg<{ establishmentId: string; revenue: string }[]>`
          select establishment_id as "establishmentId",
            coalesce(sum(quantity * unit_price), 0) as revenue
          from product_sales
          where paid and sale_date between ${from} and ${to}
          group by 1`,
        pg<
          {
            establishmentId: string
            month: string
            total: number
            revenue: string
          }[]
        >`
          select establishment_id as "establishmentId",
            to_char(date, 'YYYY-MM') as month, count(*)::int as total,
            coalesce(sum(payment_amount) filter (where status = 'completed'), 0)
              as revenue
          from appointments where date between ${firstMonth} and ${to}
          group by 1, 2`,
        pg<{ establishmentId: string; month: string; revenue: string }[]>`
          select establishment_id as "establishmentId",
            to_char(sale_date, 'YYYY-MM') as month,
            coalesce(sum(quantity * unit_price), 0) as revenue
          from product_sales
          where paid and sale_date between ${firstMonth} and ${to}
          group by 1, 2`,
      ])

      const matches = (uf: UF | null, city: string | null) =>
        (!stateFilter || uf === stateFilter) &&
        (!cityFilter || city === cityFilter)

      // Lojas e a localização de cada uma (a do dono).
      const establishmentsById = new Map(
        establishmentRows.map(e => {
          const uf = toUF(e.state)
          return [
            e.id,
            { ...e, uf, cityName: uf ? normalizeCity(e.city) : null },
          ]
        })
      )
      const inFilter = new Set(
        [...establishmentsById.values()]
          .filter(e => matches(e.uf, e.cityName))
          .map(e => e.id)
      )

      // Clientes por estado/cidade (o do cliente ou, sem ele, o da loja).
      const byState = new Map<
        UF,
        { customers: number; establishments: number }
      >()
      const byCity = new Map<
        string,
        { uf: UF; city: string; customers: number; establishments: number }
      >()
      const stateEntry = (uf: UF) => {
        let entry = byState.get(uf)
        if (!entry) {
          entry = { customers: 0, establishments: 0 }
          byState.set(uf, entry)
        }
        return entry
      }
      const cityEntry = (uf: UF, city: string) => {
        const key = `${uf}|${city}`
        let entry = byCity.get(key)
        if (!entry) {
          entry = { uf, city, customers: 0, establishments: 0 }
          byCity.set(key, entry)
        }
        return entry
      }

      let customers = 0
      let newCustomers = 0
      let customersWithoutLocation = 0
      const customersByEstablishment = new Map<string, number>()
      const newCustomersByMonth = new Map<string, number>()
      for (const row of customerRows) {
        const est = establishmentsById.get(row.establishmentId)
        const ownUF = toUF(row.state)
        const uf = ownUF ?? est?.uf ?? null
        const city = ownUF ? normalizeCity(row.city) : (est?.cityName ?? null)

        if (uf) {
          stateEntry(uf).customers += row.total
          if (!stateFilter || uf === stateFilter) {
            if (city) cityEntry(uf, city).customers += row.total
          }
        }
        if (!matches(uf, city)) continue

        customers += row.total
        if (!uf) customersWithoutLocation += row.total
        if (row.month >= from && row.month <= to) newCustomers += row.total
        const month = row.month.slice(0, 7)
        newCustomersByMonth.set(
          month,
          (newCustomersByMonth.get(month) ?? 0) + row.total
        )
        customersByEstablishment.set(
          row.establishmentId,
          (customersByEstablishment.get(row.establishmentId) ?? 0) + row.total
        )
      }

      let newEstablishments = 0
      for (const est of establishmentsById.values()) {
        if (est.uf) {
          stateEntry(est.uf).establishments += 1
          if ((!stateFilter || est.uf === stateFilter) && est.cityName) {
            cityEntry(est.uf, est.cityName).establishments += 1
          }
        }
        const created = est.createdAt
        if (inFilter.has(est.id) && created >= from && created <= to) {
          newEstablishments += 1
        }
      }

      const employees = employeeRows
        .filter(r => inFilter.has(r.establishmentId))
        .reduce((sum, r) => sum + r.total, 0)

      // Agendamentos e faturamento das lojas no período.
      const appointmentsByEstablishment = new Map(
        appointmentRows.map(r => [r.establishmentId, r])
      )
      const productsByEstablishment = new Map(
        productRows.map(r => [r.establishmentId, Number(r.revenue)])
      )
      let appointments = 0
      let completed = 0
      let canceled = 0
      let servicesRevenue = 0
      let productsRevenue = 0
      for (const id of inFilter) {
        const a = appointmentsByEstablishment.get(id)
        if (a) {
          appointments += a.total
          completed += a.completed
          canceled += a.canceled
          servicesRevenue += Number(a.revenue)
        }
        productsRevenue += productsByEstablishment.get(id) ?? 0
      }
      const revenue = servicesRevenue + productsRevenue

      // Assinaturas do Agendar (receita da plataforma).
      const saas = {
        mrr: 0,
        active: 0,
        trialing: 0,
        pastDue: 0,
        canceled: 0,
        withoutPlan: 0,
        partners: 0,
      }
      for (const row of subscriptionRows) {
        const uf = toUF(row.state)
        if (!matches(uf, uf ? normalizeCity(row.city) : null)) continue
        saas.partners += 1
        if (!row.status) saas.withoutPlan += 1
        else if (row.status === "active") {
          saas.active += 1
          saas.mrr += Number(row.price) / Math.max(1, row.intervalMonth)
        } else if (row.status === "trialing") saas.trialing += 1
        else if (["past_due", "unpaid"].includes(row.status)) saas.pastDue += 1
        else saas.canceled += 1
      }

      // Evolução mês a mês (12 meses até o fim do período).
      const monthly = new Map(
        months.map(month => [
          month,
          { month, newCustomers: 0, appointments: 0, revenue: 0 },
        ])
      )
      for (const row of monthlyAppointmentRows) {
        const entry = monthly.get(row.month)
        if (!entry || !inFilter.has(row.establishmentId)) continue
        entry.appointments += row.total
        entry.revenue += Number(row.revenue)
      }
      for (const row of monthlyProductRows) {
        const entry = monthly.get(row.month)
        if (!entry || !inFilter.has(row.establishmentId)) continue
        entry.revenue += Number(row.revenue)
      }
      for (const [month, total] of newCustomersByMonth) {
        const entry = monthly.get(month)
        if (entry) entry.newCustomers += total
      }

      const topEstablishments = [...inFilter]
        .map(id => {
          const est = establishmentsById.get(id)!
          const a = appointmentsByEstablishment.get(id)
          return {
            id,
            name: est.name,
            slug: est.slug,
            active: est.active,
            uf: est.uf,
            city: est.cityName,
            customers: customersByEstablishment.get(id) ?? 0,
            appointments: a?.total ?? 0,
            revenue:
              Number(a?.revenue ?? 0) + (productsByEstablishment.get(id) ?? 0),
          }
        })
        .sort((x, y) => y.revenue - x.revenue || y.customers - x.customers)
        .slice(0, 10)

      const states = (Object.keys(BRAZIL_STATES) as UF[]).map(uf => ({
        uf,
        name: BRAZIL_STATES[uf].name,
        region: BRAZIL_STATES[uf].region,
        customers: byState.get(uf)?.customers ?? 0,
        establishments: byState.get(uf)?.establishments ?? 0,
      }))

      const cities = [...byCity.values()]
        .sort(
          (x, y) =>
            y.customers - x.customers || y.establishments - x.establishments
        )
        .slice(0, 30)

      return {
        period: { from, to },
        filters: { state: stateFilter, city: cityFilter },
        totals: {
          establishments: inFilter.size,
          activeEstablishments: [...inFilter].filter(
            id => establishmentsById.get(id)?.active
          ).length,
          newEstablishments,
          employees,
          customers,
          newCustomers,
          customersWithoutLocation,
          appointments,
          completedAppointments: completed,
          canceledAppointments: canceled,
          revenue: money(revenue),
          servicesRevenue: money(servicesRevenue),
          productsRevenue: money(productsRevenue),
          averageTicket: money(completed ? servicesRevenue / completed : 0),
        },
        saas: { ...saas, mrr: money(saas.mrr) },
        states,
        cities,
        monthly: [...monthly.values()].map(m => ({
          ...m,
          revenue: money(m.revenue),
        })),
        topEstablishments: topEstablishments.map(e => ({
          ...e,
          revenue: money(e.revenue),
        })),
      }
    }
  )
}
