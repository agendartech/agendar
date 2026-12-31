import { api } from "../api-client"

export type Partner = {
  id: string
  name: string
  email: string
  establishments: {
    id: string
    name: string
  }[]
  subscriptions: {
    id: string
    status: string
    endedAt: Date
    createdAt: Date
  }[]
}

interface GetPartnerResponse {
  partner: Partner
}

/** Lança o erro do axios: quem chama separa acesso vencido de falta de rede. */
export async function getPartner() {
  const response = await api.get<GetPartnerResponse>("/partner")

  return response.data
}
