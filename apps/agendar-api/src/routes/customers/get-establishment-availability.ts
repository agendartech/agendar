import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { localDayOf } from "@/utils/business-hours"
import { addDaysToDay, freeSlotsOn, loadSchedule } from "@/utils/free-slots"

/** Até onde procurar o primeiro dia com horário livre. */
const SEARCH_DAYS = 60

const scheduleQuery = z.object({
  employeeId: z.string().uuid(),
  serviceId: z.string().uuid(),
  establishmentId: z.string().uuid(),
})

export async function getAvailability(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/availability",
    {
      schema: {
        tags: ["Availability"],
        summary: "Get available time slots",
        querystring: scheduleQuery.extend({
          date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        }),
        response: {
          200: z.object({ items: z.array(z.date()) }),
        },
      },
    },
    async (request, reply) => {
      const { date, ...ids } = request.query
      const schedule = await loadSchedule({ ...ids, from: date, to: date })
      return reply.send({ items: schedule ? freeSlotsOn(schedule, date) : [] })
    }
  )

  app.withTypeProvider<ZodTypeProvider>().get(
    "/availability/next-day",
    {
      schema: {
        tags: ["Availability"],
        summary: "Get the first day with an available time slot",
        querystring: scheduleQuery,
        response: {
          200: z.object({ date: z.string().nullable() }),
        },
      },
    },
    async (request, reply) => {
      const today = localDayOf(new Date())
      const days = Array.from({ length: SEARCH_DAYS }, (_, i) =>
        addDaysToDay(today, i)
      )
      const schedule = await loadSchedule({
        ...request.query,
        from: today,
        to: days[days.length - 1],
      })
      const date =
        schedule && days.find(day => freeSlotsOn(schedule, day).length > 0)
      return reply.send({ date: date ?? null })
    }
  )
}
