import type { PaymentType } from "@/http/appointments/checkin"
import { api } from "@/lib/api-client"

/** Valores em centavos ("9990" = R$ 99,90). */
export interface ClubPlan {
  id: string
  name: string
  description: string | null
  price: string
  monthlyLimit: number | null
  active: boolean
  activeMembers: number
  /** Serviços incluídos; vazio = todos. */
  services: { id: string; name: string }[]
}

export interface ClubPlanInput {
  name: string
  description?: string | null
  price: string
  monthlyLimit?: number | null
  active?: boolean
  /** Vazio = todos os serviços. */
  serviceIds?: string[]
}

export type ClubMemberStatus = "pending" | "active" | "canceled"

export interface ClubMember {
  id: string
  status: ClubMemberStatus
  paidUntil: string | null
  /** Mensalidade automática no cartão. */
  autoRenew: boolean
  createdAt: string
  customer: { id: string; name: string; phoneNumber: string }
  plan: { id: string; name: string; price: string }
}

export interface ClubCoverage {
  planName: string
  paidUntil: string
  monthlyLimit: number | null
  /** Serviços cobertos; null = todos. */
  serviceIds: string[] | null
  usedThisMonth: number
  covered: boolean
}

export type ClubPaymentType = Exclude<
  PaymentType,
  "package" | "loyalty" | "subscription"
>

export async function getClub() {
  const response = await api.get<{ enabled: boolean; plans: ClubPlan[] }>(
    "/club"
  )
  return response.data
}

export async function setClubEnabled(enabled: boolean) {
  await api.patch("/club", { enabled })
}

export async function createClubPlan(input: ClubPlanInput) {
  await api.post("/club/plans", input)
}

export async function updateClubPlan({
  id,
  ...input
}: Partial<ClubPlanInput> & { id: string }) {
  await api.put(`/club/plans/${id}`, input)
}

export async function getClubMembers() {
  const response = await api.get<ClubMember[]>("/club/members")
  return response.data
}

export async function addClubMember(input: {
  customerId: string
  planId: string
}) {
  await api.post("/club/members", input)
}

export async function payClubMember(input: {
  id: string
  paymentType: ClubPaymentType
  date: string
}) {
  const { id, ...body } = input
  const response = await api.post<{ paidUntil: string }>(
    `/club/members/${id}/payments`,
    body
  )
  return response.data
}

export async function cancelClubMember(id: string) {
  await api.post(`/club/members/${id}/cancel`)
}

export interface ClubPendingMembership {
  planName: string
  /** Mensalidade em centavos. */
  price: string
  monthlyLimit: number | null
  serviceIds: string[] | null
}

/**
 * Assinatura cobrindo o dia (`coverage`) e, sem ela, a assinatura que
 * aguarda o primeiro pagamento (`pending`): a comanda cobra a mensalidade no
 * primeiro serviço do plano e a assinatura é ativada ao fechar.
 */
export async function getClubCoverage(params: {
  customerId: string
  date: string
}) {
  const response = await api.get<{
    coverage: ClubCoverage | null
    pending: ClubPendingMembership | null
  }>("/club/coverage", { params })
  return response.data
}
