import { and, eq, gt, lt, ne, sql } from "drizzle-orm"
import type { db } from "@/db"
import {
  appointments,
  employeeRecurringBlocks,
  employeeTimeBlocks,
} from "@/db/schema"
import { DateUtils } from "@/utils/get-date"

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

type ConflictInput = {
  employeeId: string
  establishmentId: string
  start: Date
  end: Date
}

/**
 * Serializa a criação de agendamentos do mesmo profissional dentro da
 * transação, evitando que duas reservas simultâneas passem pela checagem
 * de conflito. O lock é liberado no fim da transação.
 */
export async function lockEmployeeSchedule(
  tx: DbTransaction,
  employeeId: string
) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`schedule:${employeeId}`}))`
  )
}

/**
 * Verifica se o intervalo conflita com agendamentos não cancelados,
 * bloqueios pontuais ou bloqueios recorrentes do profissional.
 * Retorna a mensagem de erro ou null se o horário estiver livre.
 *
 * Os horários seguem a convenção da API: hora local gravada como UTC.
 */
export async function findScheduleConflict(
  tx: DbTransaction,
  { employeeId, establishmentId, start, end }: ConflictInput
): Promise<string | null> {
  const [appointment] = await tx
    .select({ id: appointments.id })
    .from(appointments)
    .where(
      and(
        eq(appointments.employeeId, employeeId),
        eq(appointments.establishmentId, establishmentId),
        ne(appointments.status, "canceled"),
        lt(appointments.startTime, end),
        gt(appointments.endTime, start)
      )
    )
    .limit(1)
  if (appointment) return "Já existe um agendamento neste horário"

  const [block] = await tx
    .select({ id: employeeTimeBlocks.id })
    .from(employeeTimeBlocks)
    .where(
      and(
        eq(employeeTimeBlocks.employeeId, employeeId),
        lt(employeeTimeBlocks.startsAt, end),
        gt(employeeTimeBlocks.endsAt, start)
      )
    )
    .limit(1)
  if (block) return "Horário bloqueado pelo funcionário"

  const recurringBlocks = await tx
    .select()
    .from(employeeRecurringBlocks)
    .where(
      and(
        eq(employeeRecurringBlocks.employeeId, employeeId),
        eq(employeeRecurringBlocks.weekday, start.getUTCDay())
      )
    )
  const hasRecurringConflict = recurringBlocks.some(recurring => {
    const blockStart = DateUtils.combineDateAndTimeUTC(
      start,
      recurring.startTime
    )
    const blockEnd = DateUtils.combineDateAndTimeUTC(start, recurring.endTime)
    return start < blockEnd && end > blockStart
  })
  if (hasRecurringConflict) {
    return "Horário bloqueado recorrentemente pelo funcionário"
  }

  return null
}

/**
 * Formata data ("YYYY-MM-DD") e hora ("HH:mm[:ss]") do agendamento para
 * exibição, sem depender do fuso horário do servidor.
 */
export function formatAppointmentDateTime(date: Date, startTime: string) {
  const [year, month, day] = date.toISOString().slice(0, 10).split("-")
  const [hour, minute = "00"] = startTime.split(":")
  const time = `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`
  return {
    short: `${day}/${month} às ${time}`,
    full: `${day}/${month}/${year} às ${time}`,
  }
}
