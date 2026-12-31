import { api } from "@/lib/api-client"
import type { Customer } from "@/lib/validations/customer"

/** Cliente com o resumo de atendimentos e gastos no salão. */
export type CustomerWithStats = Customer & {
  visits: number
  /** Serviços + produtos, em centavos. */
  spentCents: number
  /** "YYYY-MM-DD" do último atendimento concluído. */
  lastVisit: string | null
  nextAppointment: string | null
}

export async function getCustomers() {
  const response = await api.get<CustomerWithStats[]>("/customers")

  return response.data
}
