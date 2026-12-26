import { env } from "@/env"
import { api } from "@/lib/api-client"

export type AvailabilityParams = {
  date: string
  employeeId: string
  serviceId: string
  establishmentId: string
}

export type GetAvailabilityResponse = {
  items: string[]
}

export async function getAvailability(params: AvailabilityParams) {
  const response = await api.get<GetAvailabilityResponse>("/availability", {
    params,
  })

  return response.data.items
}

/**
 * Avisa quando os horários livres podem ter mudado (alguém agendou, cancelou
 * ou bloqueou) e a cada conexão, pois o que mudou sem ela se perdeu. O
 * navegador religa sozinho. Retorna a função que desliga.
 */
export function watchAvailability(
  params: Pick<AvailabilityParams, "employeeId" | "establishmentId">,
  onChange: () => void
) {
  const url = new URL("/availability/stream", env.VITE_API_URL)
  url.search = new URLSearchParams(params).toString()
  const source = new EventSource(url)
  source.onopen = onChange
  source.onmessage = onChange
  return () => source.close()
}
