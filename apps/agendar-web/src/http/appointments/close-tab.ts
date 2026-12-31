import { api } from "@/lib/api-client"
import type { PaymentType } from "./checkin"

export interface CloseTabItem {
  appointmentId: string
  paymentType: PaymentType
  paymentAmount: string
}

export interface CloseTabProduct {
  productId: string
  quantity: number
}

/**
 * Fecha a comanda: conclui todos os serviços e lança os produtos vendidos
 * (baixando o estoque) numa operação só.
 */
export async function closeTab({
  items,
  products = [],
  productPaymentType,
  paymentNote,
}: {
  items: CloseTabItem[]
  products?: CloseTabProduct[]
  productPaymentType?: PaymentType
  paymentNote?: string
}) {
  await api.post("/partner/appointments/close-tab", {
    items,
    products,
    productPaymentType,
    paymentNote,
  })
}
