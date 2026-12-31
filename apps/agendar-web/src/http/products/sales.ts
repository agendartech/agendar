import type { PaymentType } from "@/http/appointments/checkin"
import { api } from "@/lib/api-client"

export type CounterPaymentType = Exclude<PaymentType, "package" | "loyalty">

export interface SaleCustomer {
  id: string
  name: string
  phoneNumber: string
}

/** Produto lançado na comanda e ainda não pago. Preço em centavos. */
export interface OpenSaleItem {
  id: string
  productId: string | null
  productName: string
  image: string | null
  quantity: number
  unitPrice: string
}

export async function searchSaleCustomers(search: string) {
  const response = await api.get<SaleCustomer[]>("/products/sales/customers", {
    params: search ? { search } : undefined,
  })
  return response.data
}

export async function sellProducts(input: {
  customerId?: string | null
  items: { productId: string; quantity: number }[]
  paid: boolean
  paymentType?: CounterPaymentType
  date?: string
}) {
  await api.post("/products/sales", input)
}

export async function getOpenSales(customerId: string) {
  const response = await api.get<OpenSaleItem[]>("/products/sales/open", {
    params: { customerId },
  })
  return response.data
}

export async function removeOpenSale(id: string) {
  await api.delete(`/products/sales/${id}`)
}

export async function payOpenSales(input: {
  customerId: string
  paymentType: CounterPaymentType
  date?: string
}) {
  await api.post("/products/sales/pay", input)
}
