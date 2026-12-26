import { handleApiError } from "@/utils"
import { api } from "../api-client"

export type GetNetRevenueResponse = {
  value: number
  /** false para o profissional: sem despesas nem salários no valor. */
  includesExpenses: boolean
}

export type GetNetRevenueParams = {
  startDate: string
  endDate: string
}

export async function getNetRevenue(params: GetNetRevenueParams) {
  try {
    const result = await api.get<GetNetRevenueResponse>(
      "/establishments/net-revenue",
      { params }
    )

    return {
      data: result.data,
      error: null,
    }
  } catch (err) {
    const { error } = handleApiError(err)

    return {
      data: null,
      error,
    }
  }
}
