import { api } from "@/lib/api-client"

/** Evento na janela: a faixa de aviso do painel confere a lista na hora. */
export const APPOINTMENT_CANCELED = "agendar.appointment-canceled"

export type CancelAppointmentParams = {
  appointmentId: string
  reason: string
}

export async function cancelAppointment({
  appointmentId,
  reason,
}: CancelAppointmentParams) {
  await api.patch(`/partner/appointments/${appointmentId}/cancel`, { reason })
  window.dispatchEvent(new Event(APPOINTMENT_CANCELED))
}
