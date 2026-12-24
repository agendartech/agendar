import { useQuery } from "@tanstack/react-query"
import {
  type GetEmployeeServicesParams,
  getEmployeeServices,
} from "@/http/reports/get-employee-services"
import { queryKeys } from "@/lib/query-keys"

// ========== QUERIES ==========

export function useEmployeeServices(params: GetEmployeeServicesParams) {
  return useQuery({
    queryKey: queryKeys.employeeServices(params),
    queryFn: () => getEmployeeServices(params),
  })
}
