import { useQuery } from "@tanstack/react-query"
import {
  type GetNetRevenueParams,
  type GetNetRevenueResponse,
  getNetRevenue,
} from "@/http/reports/get-net-revenue"

export function useNetRevenue(params: GetNetRevenueParams) {
  return useQuery<GetNetRevenueResponse, string>({
    queryKey: ["reports", "net-revenue", params],
    queryFn: async () => {
      const { data, error } = await getNetRevenue(params)
      if (error) throw error
      return data ?? { value: 0, includesExpenses: true }
    },
    enabled: !!params.startDate && !!params.endDate,
    staleTime: 5 * 60 * 1000,
  })
}
