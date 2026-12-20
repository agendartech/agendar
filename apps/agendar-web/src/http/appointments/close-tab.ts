import { api } from "@/lib/api-client"
import type { PaymentType } from "./checkin"

export interface CloseTabItem {
  appointmentId: string
  paymentType: PaymentType
  paymentAmount: string
}

/** Fecha a comanda: conclui todos os itens numa operação só. */
export async function closeTab({
  items,
  paymentNote,
}: {
  items: CloseTabItem[]
  paymentNote?: string
}) {
  await api.post("/partner/appointments/close-tab", { items, paymentNote })
}
