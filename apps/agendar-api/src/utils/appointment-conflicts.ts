import { and, eq, gt, lt, ne, sql } from "drizzle-orm"
import type { db } from "@/db"
import {
  appointments,
  employeeRecurringBlocks,
  employeeTimeBlocks,
} from "@/db/schema"
import {
  localDayOf,
  utcRangeOnLocalDay,
  utcTimeOnLocalDay,
  weekdayOf,
} from "@/utils/business-hours"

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
 * `start` e `end` são instantes UTC; o dia da semana é o do salão.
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

  const day = localDayOf(start)
  const recurringBlocks = await tx
    .select()
    .from(employeeRecurringBlocks)
    .where(
      and(
        eq(employeeRecurringBlocks.employeeId, employeeId),
        eq(employeeRecurringBlocks.weekday, weekdayOf(day))
      )
    )
  const hasRecurringConflict = recurringBlocks.some(recurring => {
    const block = utcRangeOnLocalDay(
      day,
      recurring.startTime,
      recurring.endTime
    )
    return start < block.end && end > block.start
  })
  if (hasRecurringConflict) {
    return "Horário bloqueado recorrentemente pelo funcionário"
  }

  return null
}

const displayTimeFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
})

/**
 * Formata o agendamento para exibição nos avisos. `date` é o dia escolhido
 * pelo cliente e `startTime` ("HH:mm[:ss]") vem em UTC, como os apps mandam;
 * a hora sai no horário de Brasília, como no lembrete.
 */
export function formatAppointmentDateTime(date: Date, startTime: string) {
  const [year, month, day] = date.toISOString().slice(0, 10).split("-")
  const time = displayTimeFormat.format(
    utcTimeOnLocalDay(date.toISOString().slice(0, 10), startTime)
  )
  return {
    short: `${day}/${month} às ${time}`,
    full: `${day}/${month}/${year} às ${time}`,
  }
}
