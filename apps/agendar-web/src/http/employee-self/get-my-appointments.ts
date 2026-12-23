import { api } from "@/lib/api-client"

export interface MyAppointment {
  id: string
  startTime: string
  endTime: string
  status: string
  /** Centavos; só no concluído. 0 = assinatura, pacote ou brinde. */
  paidAmount: string | null
  paymentType: string | null
  service: {
    id: string
    name: string
    servicePrice: string
  }
  customer: {
    id: string
    name: string
    phoneNumber: string
  }
}

export interface GetMyAppointmentsParams {
  page?: number
  perPage?: number
  startDate?: string
  endDate?: string
  status?: string
}

export interface GetMyAppointmentsResponse {
  appointments: MyAppointment[]
  total: number
}

export async function getMyAppointments(params: GetMyAppointmentsParams) {
  const response = await api.get<GetMyAppointmentsResponse>(
    "/employee/appointments",
    { params }
  )
  return response.data
}

/** Todos os agendamentos do período: a API devolve no máximo 100 por vez. */
export async function getAllMyAppointments(
  params: Omit<GetMyAppointmentsParams, "page" | "perPage">
) {
  const appointments: MyAppointment[] = []
  for (let page = 1; ; page++) {
    const data = await getMyAppointments({ ...params, page, perPage: 100 })
    appointments.push(...data.appointments)
    if (!data.appointments.length || appointments.length >= data.total) {
      return appointments
    }
  }
}
