import { adminApi } from "@/lib/admin-api-client"

export interface AdminOverviewParams {
  from: string
  to: string
  state?: string
  city?: string
}

export interface AdminStateSummary {
  uf: string
  name: string
  region: string
  customers: number
  establishments: number
}

export interface AdminOverview {
  period: { from: string; to: string }
  filters: { state: string | null; city: string | null }
  totals: {
    establishments: number
    activeEstablishments: number
    newEstablishments: number
    employees: number
    customers: number
    newCustomers: number
    customersWithoutLocation: number
    appointments: number
    completedAppointments: number
    canceledAppointments: number
    revenue: string
    servicesRevenue: string
    productsRevenue: string
    averageTicket: string
  }
  saas: {
    mrr: string
    active: number
    trialing: number
    pastDue: number
    canceled: number
    withoutPlan: number
    partners: number
  }
  states: AdminStateSummary[]
  cities: {
    uf: string
    city: string
    customers: number
    establishments: number
  }[]
  monthly: {
    month: string
    newCustomers: number
    appointments: number
    revenue: string
  }[]
  topEstablishments: {
    id: string
    name: string
    slug: string
    active: boolean
    uf: string | null
    city: string | null
    customers: number
    appointments: number
    revenue: string
  }[]
}

export async function getAdminOverview(params: AdminOverviewParams) {
  const response = await adminApi.get<AdminOverview>(
    "/admin/reports/overview",
    { params }
  )
  return response.data
}
