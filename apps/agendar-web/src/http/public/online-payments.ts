import { api } from "@/lib/api-client"

/** Formas de pagar pacotes e assinaturas pelo link. */
export interface PaymentOptions {
  online: boolean
  store: boolean
}

/** Valores em centavos. */
export interface OnlinePurchase {
  id: string
  /** Pacote ou assinatura comprada (vários pagamentos podem ser dela). */
  targetId: string
  kind: "package" | "club"
  name: string
  amount: string
  status:
    | "pending"
    | "processing"
    | "active"
    | "finished"
    | "canceled"
    | "expired"
    | "returned"
  /**
   * Com status "pending": Pix gerado, cartão em análise ou recusado. Null: o
   * cliente voltou sem tentar pagar.
   */
  attempt: "waiting" | "review" | "refused" | null
  checkoutUrl: string | null
  sessions: { remaining: number; total: number } | null
  paidUntil: string | null
  autoRenew: boolean
  /** Quanto volta se cancelar agora. */
  cancelRefund: string
  refund: { status: "pending" | "done"; amount: string } | null
}

type Buyer = { name: string; phone: string }
export type StartPaymentInput = Buyer &
  (
    | { type: "package"; packageId: string }
    | { type: "club"; planId: string }
    | { type: "club-auto"; planId: string; email: string }
  )

export async function startOnlinePayment(
  slug: string,
  input: StartPaymentInput
) {
  const response = await api.post<{ id: string; key: string; url: string }>(
    `/public/${slug}/online-payments`,
    input
  )
  return response.data
}

export async function getOnlinePurchase(slug: string, id: string, key: string) {
  const response = await api.get<OnlinePurchase>(
    `/public/${slug}/online-payments/${id}`,
    { params: { key } }
  )
  return response.data
}

export async function cancelOnlinePurchase(
  slug: string,
  input: { id: string; key: string; mode: "all" | "renewal" }
) {
  const { id, ...body } = input
  const response = await api.post<OnlinePurchase>(
    `/public/${slug}/online-payments/${id}/cancel`,
    body
  )
  return response.data
}
