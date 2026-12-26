import { and, eq } from "drizzle-orm"
import type { db as database } from "@/db"
import {
  type EstablishmentAvailability,
  establishmentAvailability,
} from "@/db/schema"
import type { DbTransaction } from "@/utils/appointment-conflicts"

/**
 * Horários do salão (abertura, pausa, bloqueio recorrente) e o `startTime` do
 * agendamento são guardados como hora UTC, sem o dia. O dia é sempre o do
 * salão, no horário de Brasília: das 21h em diante a hora UTC já é a
 * madrugada do dia seguinte.
 */
const UTC_OFFSET_HOURS = 3
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** O cliente demora a preencher os dados: aceita o horário recém-começado. */
const PAST_TOLERANCE_MS = 15 * 60 * 1000

/** Instante da hora UTC ("HH:mm[:ss]") dentro do dia do salão. */
export function utcTimeOnLocalDay(day: string, time: string) {
  const [hour, minute = 0] = time.split(":").map(Number)
  // Alguns navegadores mandam "24:30" para meia-noite e meia.
  const utcHour = hour % 24
  const instant = new Date(`${day}T00:00:00Z`)
  instant.setUTCHours(utcHour, minute)
  return utcHour < UTC_OFFSET_HOURS
    ? new Date(instant.getTime() + DAY_MS)
    : instant
}

/** Intervalo no dia do salão; fim igual ou antes do início é meia-noite. */
export function utcRangeOnLocalDay(day: string, from: string, to: string) {
  const start = utcTimeOnLocalDay(day, from)
  const end = utcTimeOnLocalDay(day, to)
  return {
    start,
    end: end <= start ? new Date(end.getTime() + DAY_MS) : end,
  }
}

/** Dia do salão ("YYYY-MM-DD") em que o instante cai. */
export function localDayOf(instant: Date) {
  return new Date(instant.getTime() - UTC_OFFSET_HOURS * HOUR_MS)
    .toISOString()
    .slice(0, 10)
}

export function weekdayOf(day: string) {
  return new Date(`${day}T00:00:00Z`).getUTCDay()
}

/** Expediente do salão no dia, ou `null` se não abre. */
export async function getBusinessHours(
  tx: DbTransaction | typeof database,
  establishmentId: string,
  day: string
) {
  const availability = await tx.query.establishmentAvailability.findFirst({
    where: and(
      eq(establishmentAvailability.establishmentId, establishmentId),
      eq(establishmentAvailability.weekday, weekdayOf(day))
    ),
  })
  return availability ? businessHoursOn(availability, day) : null
}

/** Expediente cadastrado para o dia da semana, aplicado ao dia. */
export function businessHoursOn(
  availability: Pick<
    EstablishmentAvailability,
    "opensAt" | "closesAt" | "breakStart" | "breakEnd"
  >,
  day: string
) {
  const { opensAt, closesAt, breakStart, breakEnd } = availability
  const { start, end } = utcRangeOnLocalDay(day, opensAt, closesAt)
  // Depois da meia-noite o agendamento seria de outro dia: a agenda vai até lá.
  const midnight = new Date(
    Date.parse(`${day}T00:00:00Z`) + DAY_MS + UTC_OFFSET_HOURS * HOUR_MS
  )
  return {
    start,
    end: end > midnight ? midnight : end,
    pause:
      breakStart && breakEnd
        ? utcRangeOnLocalDay(day, breakStart, breakEnd)
        : null,
  }
}

/** Motivo para recusar o horário (passado ou fora do expediente), ou null. */
export async function findBookingProblem(
  tx: DbTransaction | typeof database,
  input: { establishmentId: string; day: string; start: Date; end: Date }
) {
  const { start, end } = input
  if (Number.isNaN(start.getTime())) return "Horário inválido"
  if (start.getTime() < Date.now() - PAST_TOLERANCE_MS) {
    return "Este horário já passou"
  }
  const hours = await getBusinessHours(tx, input.establishmentId, input.day)
  if (!hours) return "O estabelecimento não abre neste dia"
  if (start < hours.start || end > hours.end) {
    return "Fora do horário de atendimento"
  }
  if (hours.pause && start < hours.pause.end && end > hours.pause.start) {
    return "Horário de pausa do estabelecimento"
  }
  return null
}
