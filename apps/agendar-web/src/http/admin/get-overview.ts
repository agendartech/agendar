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
  subscribers: number
  paying: number
}

export interface AdminOverview {
  period: { from: string; to: string }
  filters: { state: string | null; city: string | null }
  subscribers: {
    total: number
    paying: number
    trialing: number
    late: number
    canceled: number
    withoutPlan: number
    newInPeriod: number
    canceledInPeriod: number
    trialsEndingSoon: number
    churnRate: number
  }
  revenue: { mrr: string; arr: string; arpa: string; lostMrr: string }
  usage: { establishments: number; employees: number }
  withoutLocation: number
  plans: {
    name: string
    price: string
    intervalMonth: number
    paying: number
    trialing: number
    canceled: number
    mrr: string
    share: number
  }[]
  states: AdminStateSummary[]
  cities: { uf: string; city: string; subscribers: number; paying: number }[]
  monthly: { month: string; newSubscribers: number; canceled: number }[]
  recentSubscribers: {
    id: string
    name: string
    email: string
    uf: string | null
    city: string | null
    createdAt: string
    status: string | null
    planName: string | null
    monthly: string
    establishments: number
    employees: number
  }[]
}

export async function getAdminOverview(params: AdminOverviewParams) {
  const response = await adminApi.get<AdminOverview>(
    "/admin/reports/overview",
    { params }
  )
  return response.data
}
