import { api } from "@/lib/api-client"

/** Formas conferidas no caixa. Valores sempre em centavos. */
export const COUNTED_METHODS = [
  "cash",
  "debit_card",
  "credit_card",
  "pix",
] as const
export type CountedMethod = (typeof COUNTED_METHODS)[number]

export const METHOD_LABEL: Record<string, string> = {
  cash: "Dinheiro",
  pix: "Pix",
  debit_card: "Cartão de débito",
  credit_card: "Cartão de crédito",
  other: "Outro",
  online: "Pagamento online",
}

export interface CashExpected {
  cash: number
  pix: number
  debit_card: number
  credit_card: number
  other: number
  /** Só o que foi recebido (sem o fundo de troco). */
  salesCents: number
  receipts: number
}

export interface CashRegister {
  id: string
  openedAt: string
  openedByName: string
  openingCents: number
  closedAt: string | null
  closedByName: string | null
  expected: CashExpected
  counted: Partial<Record<CountedMethod, number | null>> | null
  note: string | null
  difference: {
    byMethod: Partial<Record<CountedMethod, number | null>>
    totalCents: number
  } | null
}

export interface CashRegisterState {
  operatorName: string
  open: CashRegister | null
  closings: CashRegister[]
}

export interface CashDayItem {
  id: string
  kind: "service" | "product" | "subscription"
  name: string
  time: string | null
  professionalName: string | null
  package: boolean
  amountCents: number
  status: "open" | "paid" | "canceled"
  paymentType: string | null
}

export interface CashDayTab {
  key: string
  customer: { id: string; name: string; phoneNumber: string } | null
  status: "open" | "closed" | "canceled"
  totalCents: number
  firstTime: string | null
  items: CashDayItem[]
}

export interface CashDay {
  summary: {
    toReceive: { count: number; totalCents: number }
    received: { count: number; totalCents: number }
    byMethod: Record<string, { count: number; totalCents: number }>
    canceled: number
  }
  tabs: CashDayTab[]
}

export async function getCashRegister() {
  const response = await api.get<CashRegisterState>("/cash-register")
  return response.data
}

export async function openCashRegister(openingCents: number) {
  await api.post("/cash-register/open", { openingCents })
}

export async function closeCashRegister(input: {
  counted: { cash: number } & Partial<Record<CountedMethod, number | null>>
  note?: string
}) {
  const response = await api.post<CashRegister>("/cash-register/close", input)
  return response.data
}

export async function getCashDay(date: string) {
  const response = await api.get<CashDay>("/cash-register/day", {
    params: { date },
  })
  return response.data
}
