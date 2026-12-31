import { api } from "@/lib/api-client"

/** Marca (ou desmarca) o serviço como pronto; a cobrança fica na comanda. */
export async function setServiceDone({
  appointmentId,
  done,
}: {
  appointmentId: string
  done: boolean
}) {
  await api.patch(`/partner/appointments/${appointmentId}/done`, { done })
}
