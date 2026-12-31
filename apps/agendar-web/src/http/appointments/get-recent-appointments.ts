import { api } from "@/lib/api-client"

export type RecentAppointment = {
  id: string
  status: "scheduled" | "completed" | "canceled"
  date: string
  /** Data e hora já formatadas, ex.: "sáb 20/12 às 14:00". */
  when: string
  serviceName: string
  professionalId: string
  professionalName: string
  customerName: string
}

/** Agendamentos criados nas últimas 24h (profissional vê só os próprios). */
export async function getRecentAppointments() {
  const response = await api.get<{ appointments: RecentAppointment[] }>(
    "/establishments/appointments/recent"
  )
  return response.data.appointments
}
