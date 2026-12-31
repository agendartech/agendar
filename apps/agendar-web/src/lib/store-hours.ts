import { convertUTCToLocalTime } from "@/lib/utils"
import type { Availability } from "@/lib/validations/availability"

/**
 * Abertura e fechamento da loja no dia da semana ("HH:mm", hora local). Em dia fechado
 * usa o primeiro dia aberto da semana; sem nenhum horário salvo, `null`.
 */
export function storeHoursOn(
  weekday: number,
  availabilities: Availability[] | undefined
) {
  const sorted = [...(availabilities ?? [])].sort(
    (a, b) => a.weekday - b.weekday
  )
  const hours = sorted.find(a => a.weekday === weekday) ?? sorted[0]
  if (!hours) return null

  const opensAt = convertUTCToLocalTime(hours.opensAt)
  const closesAt = convertUTCToLocalTime(hours.closesAt)
  // Quem fecha à meia-noite ou depois: a agenda do dia vai até 23:59.
  return { opensAt, closesAt: closesAt <= opensAt ? "23:59" : closesAt }
}
