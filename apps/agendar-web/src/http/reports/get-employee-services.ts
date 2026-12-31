import { api } from "@/lib/api-client"

export type GetEmployeeServicesParams = {
  employeeId: string
  startDate: string
  endDate: string
}

export type GetEmployeeServices = {
  establishment: string
  phone: string | null
  items: {
    id: string
    date: string
    service: string
    customer: string
    paymentType: string | null
    revenueInCents: number
    commissionInCents: number
  }[]
  totalRevenueInCents: number
  totalCommissionInCents: number
}

export async function getEmployeeServices(params: GetEmployeeServicesParams) {
  const response = await api.get<GetEmployeeServices>(
    "/establishments/employee-services",
    { params }
  )

  return response.data
}
