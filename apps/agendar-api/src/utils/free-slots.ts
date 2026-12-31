import { addMinutes, isAfter, isBefore } from "date-fns"
import { and, eq, gt, lt, ne } from "drizzle-orm"
import { db } from "@/db"
import {
  appointments,
  employeeRecurringBlocks,
  employeeTimeBlocks,
  establishmentAvailability,
  services,
} from "@/db/schema"
import {
  businessHoursOn,
  utcRangeOnLocalDay,
  weekdayOf,
} from "@/utils/business-hours"

/** Meia-noite do salão (Brasília) em hora UTC. */
const MIDNIGHT = "03:00"

interface ScheduleInput {
  establishmentId: string
  employeeId: string
  serviceId: string
  /** Primeiro e último dia do salão ("YYYY-MM-DD"), inclusive. */
  from: string
  to: string
}

type Schedule = NonNullable<Awaited<ReturnType<typeof loadSchedule>>>

/** Dia do salão `amount` dias depois. */
export function addDaysToDay(day: string, amount: number) {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

/**
 * Tudo o que ocupa a agenda do profissional no período, em uma ida ao banco.
 * `null` se o serviço não existe.
 */
export async function loadSchedule(input: ScheduleInput) {
  const { establishmentId, employeeId, serviceId } = input
  // O expediente vai no máximo até a meia-noite do último dia.
  const { start } = utcRangeOnLocalDay(input.from, MIDNIGHT, MIDNIGHT)
  const { end } = utcRangeOnLocalDay(input.to, MIDNIGHT, MIDNIGHT)

  const [service, weekHours, timeBlocks, recurringBlocks, booked] =
    await Promise.all([
      db.query.services.findFirst({
        where: eq(services.id, serviceId),
        columns: { durationInMinutes: true },
      }),
      db
        .select()
        .from(establishmentAvailability)
        .where(eq(establishmentAvailability.establishmentId, establishmentId)),
      db
        .select()
        .from(employeeTimeBlocks)
        .where(
          and(
            eq(employeeTimeBlocks.employeeId, employeeId),
            lt(employeeTimeBlocks.startsAt, end),
            gt(employeeTimeBlocks.endsAt, start)
          )
        ),
      db
        .select()
        .from(employeeRecurringBlocks)
        .where(eq(employeeRecurringBlocks.employeeId, employeeId)),
      db
        .select({
          startTime: appointments.startTime,
          endTime: appointments.endTime,
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.employeeId, employeeId),
            eq(appointments.establishmentId, establishmentId),
            lt(appointments.startTime, end),
            gt(appointments.endTime, start),
            ne(appointments.status, "canceled")
          )
        ),
    ])

  if (!service || service.durationInMinutes <= 0) return null

  return {
    duration: service.durationInMinutes,
    weekHours,
    recurringBlocks,
    busy: [
      ...timeBlocks.map(b => ({ start: b.startsAt, end: b.endsAt })),
      ...booked.map(a => ({ start: a.startTime, end: a.endTime })),
    ],
  }
}

/** Horários livres do dia, já sem os que passaram. */
export function freeSlotsOn(schedule: Schedule, day: string, now = new Date()) {
  const weekday = weekdayOf(day)
  const dayHours = schedule.weekHours.find(h => h.weekday === weekday)
  if (!dayHours) return []

  const { start, end, pause } = businessHoursOn(dayHours, day)
  const busy = [
    ...schedule.busy,
    ...schedule.recurringBlocks
      .filter(block => block.weekday === weekday)
      .map(block => utcRangeOnLocalDay(day, block.startTime, block.endTime)),
  ]
  if (pause) busy.push(pause)

  const slots: Date[] = []
  let slot = start
  while (!isAfter(addMinutes(slot, schedule.duration), end)) {
    const from = slot
    const to = addMinutes(slot, schedule.duration)
    const isBusy = busy.some(b => isBefore(from, b.end) && isAfter(to, b.start))
    if (!isBusy && isAfter(from, now)) slots.push(from)
    slot = to
  }
  return slots
}
