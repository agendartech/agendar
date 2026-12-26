import { api } from "@/lib/api-client"

export interface PaymentSettings {
  /** O Agendar já pode conectar contas do Mercado Pago. */
  available: boolean
  online: boolean
  store: boolean
  /** Clientes com mensalidade automática no cartão. */
  autoRenewals: number
  account: {
    label: string | null
    testMode: boolean
    needsReconnect: boolean
  } | null
}

/** Valores em centavos. */
export interface OnlinePayment {
  id: string
  customerName: string
  kind: "package" | "club"
  description: string
  automatic: boolean
  paidAt: string
  paymentType: "pix" | "credit_card" | "debit_card" | "other" | null
  amount: string
  netAmount: string | null
  refundedAmount: string
  refund: {
    status: "pending" | "failed" | "done"
    amount: string
    error: string | null
  } | null
}

export async function getPaymentSettings() {
  const response = await api.get<PaymentSettings>("/online-payments")
  return response.data
}

export async function updatePaymentSettings(input: {
  online: boolean
  store: boolean
}) {
  await api.patch("/online-payments/settings", input)
}

/** Página do Mercado Pago em que o dono autoriza a conta. */
export async function connectMercadoPago() {
  const response = await api.post<{ url: string }>("/online-payments/connect")
  return response.data.url
}

export async function finishMercadoPago(input: {
  code: string
  state: string
}) {
  await api.post("/online-payments/connect/finish", input)
}

export async function disconnectMercadoPago() {
  await api.delete("/online-payments/connect")
}

export interface OnlinePaymentsParams {
  startDate: string
  endDate: string
}

export async function getOnlinePayments(params: OnlinePaymentsParams) {
  const response = await api.get<{
    payments: OnlinePayment[]
    /** Devoluções por concluir, de qualquer período. */
    openRefunds: OnlinePayment[]
  }>("/online-payments/history", { params })
  return response.data
}

export async function refundOnlinePayment(input: {
  id: string
  amountCents: number
  cancel: boolean
}) {
  const { id, ...body } = input
  await api.post(`/online-payments/${id}/refund`, body)
}

export async function retryOnlineRefund(id: string) {
  await api.post(`/online-payments/${id}/refund/retry`)
}
