import { api } from "@/lib/api-client"

export interface GetProductSalesParams {
  startDate: string
  endDate: string
}

/** Valores em centavos. */
export interface GetProductSalesResponse {
  revenue: number
  cost: number
  profit: number
  unitsSold: number
  topProducts: {
    name: string
    quantity: number
    revenue: number
    profit: number
  }[]
  lowStock: { id: string; name: string; stock: number }[]
}

export async function getProductSales(params: GetProductSalesParams) {
  const response = await api.get<GetProductSalesResponse>(
    "/establishments/product-sales",
    { params }
  )
  return response.data
}
