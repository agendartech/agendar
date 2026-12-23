import { api } from "@/lib/api-client"

export interface PublicClubPlan {
  id: string
  name: string
  description: string | null
  /** Mensalidade em centavos. */
  price: string
  monthlyLimit: number | null
  /** Nomes dos serviços incluídos; vazio = todos. */
  services: string[]
}

export interface PublicClubMembership {
  status: "pending" | "active" | "canceled"
  paidUntil: string | null
  /** Mensalidade automática no cartão. */
  autoRenew: boolean
  planId: string
  planName: string
  /** Mensalidade em centavos. */
  price: string
  /** Atendimentos por mês; null = ilimitado. */
  monthlyLimit: number | null
  /** Uso no mês atual (só com a assinatura ativa hoje). */
  usedThisMonth: number | null
  /** Serviços cobertos; null = todos. */
  serviceIds: string[] | null
  /** Ativa hoje e dentro do limite do mês. */
  covered: boolean
}

export async function getPublicClubPlans(slug: string) {
  const response = await api.get<PublicClubPlan[]>(`/public/${slug}/club`)
  return response.data
}

export async function getMyClubMembership(slug: string, phone: string) {
  const response = await api.get<{ membership: PublicClubMembership | null }>(
    `/public/${slug}/club/me`,
    { params: { phone } }
  )
  return response.data.membership
}

export async function subscribeToClub(
  slug: string,
  input: { planId: string; name: string; phone: string }
) {
  await api.post(`/public/${slug}/club/subscribe`, input)
}

/** Serviços que o cliente ainda tem no saldo de pacotes já pagos. */
export interface MyPackages {
  /** Serviços com saldo em pacotes já pagos. */
  serviceIds: string[]
  /** Pacotes pagos com saldo (sessões restantes, mais antigo primeiro). */
  packages: {
    name: string
    remaining: number
    total: number
    serviceIds: string[]
  }[]
  /**
   * Pacotes comprados que aguardam o pagamento no salão. `price` em
   * centavos; `booked`: já tem agendamento em que o valor será cobrado.
   */
  pending: {
    packageId: string
    name: string
    price: string
    serviceIds: string[]
    booked: boolean
    /** Sessões que o cliente terá ao pagar. */
    total: number
  }[]
}

export async function getMyPackages(slug: string, phone: string) {
  const response = await api.get<MyPackages>(`/public/${slug}/packages/me`, {
    params: { phone },
  })
  return response.data
}

/** Compra pelo link: o pacote fica aguardando o pagamento no salão. */
export async function buyPackage(
  slug: string,
  packageId: string,
  input: { name: string; phone: string }
) {
  const response = await api.post<{ id: string }>(
    `/public/${slug}/packages/${packageId}/buy`,
    input
  )
  return response.data
}

/** O cliente desiste do pacote enquanto ele aguarda pagamento. */
export async function cancelMyPackage(
  slug: string,
  packageId: string,
  phone: string
) {
  await api.post(`/public/${slug}/packages/${packageId}/cancel`, { phone })
}

/** O cliente desiste da assinatura enquanto ela aguarda pagamento. */
export async function cancelMyClubMembership(slug: string, phone: string) {
  await api.post(`/public/${slug}/club/cancel`, { phone })
}
