import type { ClubPaymentType } from "@/http/club/club"
import { api } from "@/lib/api-client"

export interface PackagePurchase {
  id: string
  paid: boolean
  remainingSessions: number
  totalSessions: number
  purchasedAt: string
  expiresAt: string | null
  customer: { id: string; name: string; phoneNumber: string }
  /** price em centavos. */
  package: { id: string; name: string; price: string }
}

export async function getPackagePurchases() {
  const response = await api.get<PackagePurchase[]>("/packages/purchases")
  return response.data
}

export async function sellPackage(input: {
  customerId: string
  packageId: string
}) {
  await api.post("/packages/purchases", input)
}

export async function payPackagePurchase(input: {
  id: string
  paymentType: ClubPaymentType
  date: string
}) {
  const { id, ...body } = input
  const response = await api.post<{ linked: number }>(
    `/packages/purchases/${id}/payments`,
    body
  )
  return response.data
}

export async function cancelPackagePurchase(id: string) {
  await api.delete(`/packages/purchases/${id}`)
}
