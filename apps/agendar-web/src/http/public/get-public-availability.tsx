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

/** Primeiro dia ("YYYY-MM-DD") com horário livre, ou null se não achar. */
export async function getNextAvailableDay(
  params: Omit<AvailabilityParams, "date">
) {
  const response = await api.get<{ date: string | null }>(
    "/availability/next-day",
    { params }
  )

  return response.data.date
}
