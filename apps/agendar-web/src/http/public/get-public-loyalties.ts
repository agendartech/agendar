import { api } from "@/lib/api-client"

export type PublicLoyaltyProgram = {
  id: string
  name: string
  serviceRewardId: string
  serviceRewardName: string
  requiredPoints: number
  rules: {
    serviceId: string
    serviceName: string
    points: number
  }[]
  /** Pontos do cliente (pelo celular); null quando não identificado. */
  customerPoints: number | null
}

export async function getPublicLoyalties(slug: string, phone?: string) {
  const response = await api.get<PublicLoyaltyProgram[]>(
    `/public/${slug}/loyalty-programs`,
    { params: phone ? { phone } : undefined }
  )

  return response.data
}
