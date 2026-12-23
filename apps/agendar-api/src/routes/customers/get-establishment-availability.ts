import { addMinutes, isAfter, isBefore } from "date-fns"
import { and, eq, gt, lt, ne } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  appointments,
  employeeRecurringBlocks,
  employeeTimeBlocks,
  services,
} from "@/db/schema"
import {
  getBusinessHours,
  utcRangeOnLocalDay,
  weekdayOf,
} from "@/utils/business-hours"

export async function getAvailability(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/availability",
    {
      schema: {
        tags: ["Availability"],
        summary: "Get available time slots",
        querystring: z.object({
          date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          employeeId: z.string().uuid(),
          serviceId: z.string().uuid(),
          establishmentId: z.string().uuid(),
        }),
        response: {
          200: z.object({ items: z.array(z.date()) }),
        },
      },
    },
    async (request, reply) => {
      const { date, employeeId, serviceId, establishmentId } = request.query

      const hours = await getBusinessHours(db, establishmentId, date)

      if (!hours) return reply.send({ items: [] })

      const service = await db.query.services.findFirst({
        where: eq(services.id, serviceId),
        columns: { durationInMinutes: true },
      })

      if (!service || service.durationInMinutes <= 0)
        return reply.send({ items: [] })

      const serviceDuration = service.durationInMinutes

      const allSlots: Date[] = []
      let current = hours.start
      while (!isAfter(addMinutes(current, serviceDuration), hours.end)) {
        const next = addMinutes(current, serviceDuration)

        const inBreak =
          hours.pause &&
          isBefore(current, hours.pause.end) &&
          isAfter(next, hours.pause.start)

        if (!inBreak) allSlots.push(current)
        current = next
      }

      const [timeBlocks, recurringBlocks, existingAppointments] =
        await Promise.all([
          db
            .select()
            .from(employeeTimeBlocks)
            .where(
              and(
                eq(employeeTimeBlocks.employeeId, employeeId),
                lt(employeeTimeBlocks.startsAt, hours.end),
                gt(employeeTimeBlocks.endsAt, hours.start)
              )
            ),

          db
            .select()
            .from(employeeRecurringBlocks)
            .where(
              and(
                eq(employeeRecurringBlocks.employeeId, employeeId),
                eq(employeeRecurringBlocks.weekday, weekdayOf(date))
              )
            ),

          db
            .select()
            .from(appointments)
            .where(
              and(
                eq(appointments.employeeId, employeeId),
                eq(appointments.establishmentId, establishmentId),
                lt(appointments.startTime, hours.end),
                gt(appointments.endTime, hours.start),
                ne(appointments.status, "canceled")
              )
            ),
        ])

      const isSlotBlocked = (slot: Date): boolean => {
        const slotEnd = addMinutes(slot, serviceDuration)

        for (const block of timeBlocks) {
          if (
            isBefore(slot, block.endsAt) &&
            isAfter(slotEnd, block.startsAt)
          ) {
            return true
          }
        }

        for (const block of recurringBlocks) {
          const { start, end } = utcRangeOnLocalDay(
            date,
            block.startTime,
            block.endTime
          )

          if (isBefore(slot, end) && isAfter(slotEnd, start)) {
            return true
          }
        }

        for (const appt of existingAppointments) {
          if (
            isBefore(slot, appt.endTime) &&
            isAfter(slotEnd, appt.startTime)
          ) {
            return true
          }
        }

        return false
      }

      const now = new Date()
      const availableSlots = allSlots
        .filter(slot => !isSlotBlocked(slot))
        .filter(slot => isAfter(slot, now))

      return reply.send({ items: availableSlots })
    }
  )
}
