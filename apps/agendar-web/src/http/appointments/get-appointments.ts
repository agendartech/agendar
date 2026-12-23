import { api } from "@/lib/api-client"

export type Appointment = {
  id: string
  startTime: string
  endTime: string
  status: string
  /** "Pronto": o profissional marcou que o serviço foi feito. */
  serviceDoneAt: string | null
  /** Quem cancelou, quando e por quê (só o dono recebe). */
  cancellation: { at: string; by: string; reason: string | null } | null
  service: {
    id: string
    name: string
    servicePrice: string
  }
  professional: {
    id: string
    name: string
    color: string
  }
  customer: {
    id: string
    name: string
    phoneNumber: string
  }
  package?: {
    id: string
    name: string
    description: string | null
    price: string
    remainingSessions: number
    totalSessions: number
    paid: boolean
  }
}

export interface GetAppointmentsReponse {
  appointments: Appointment[]
  total: number
}

export interface GetAppointmentsParams {
  page?: number
  perPage?: number
  startDate?: string
  endDate?: string
  status?: "scheduled" | "completed" | "canceled"
  employeeId?: string
  serviceId?: string
  customerId?: string
}

export async function getAppointments(params?: GetAppointmentsParams) {
  const response = await api.get<GetAppointmentsReponse>(
    "/establishments/appointments",
    { params }
  )

  return response.data
}
