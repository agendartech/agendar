import { eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { employeeRecurringBlocks, employees } from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { localDayOf, utcTimeOnLocalDay } from "@/utils/business-hours"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"

export async function createEmployeeRecurringBlock(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()

    typedApp.register(auth)

    typedApp.post(
      "/employees/:id/recurring-blocks",
      {
        schema: {
          tags: ["Employee Recurring Blocks"],
          summary: "Create recurring weekly time block for employee",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            weekday: z.number().int().min(0).max(6),
            startTime: z.string(),
            endTime: z.string(),
            reason: z.string().optional(),
          }),
          response: {
            400: z.object({ message: z.string() }),
            403: z.object({ message: z.string() }),
            201: z.object({ id: z.string().uuid() }),
            409: z.object({ message: z.string() }),
          },
        },
      },
      async (request, reply) => {
        const { id: employeeId } = request.params
        const { weekday, startTime, endTime, reason } = request.body
        const { establishmentId, actorEmployeeId } =
          await request.getCurrentEstablishmentId()

        // Horas em UTC: um bloqueio até as 21h ou depois termina "antes" do
        // começo se comparado direto. Compara no dia do salão.
        const today = localDayOf(new Date())
        if (
          utcTimeOnLocalDay(today, startTime) >=
          utcTimeOnLocalDay(today, endTime)
        ) {
          return reply
            .status(400)
            .send({ message: "Horário inicial deve ser antes do final" })
        }

        const employee = await db.query.employees.findFirst({
          where: eq(employees.id, employeeId),
        })

        // Profissional logado só mexe nos próprios bloqueios.
        if (
          !employee ||
          employee.establishmentId !== establishmentId ||
          (actorEmployeeId && actorEmployeeId !== employee.id)
        ) {
          return reply.status(403).send({ message: "Unauthorized" })
        }

        const [block] = await db
          .insert(employeeRecurringBlocks)
          .values({
            employeeId,
            weekday,
            startTime: `${startTime}`,
            endTime: `${endTime}`,
            reason,
          })
          .returning({ id: employeeRecurringBlocks.id })

        return reply.status(201).send({ id: block.id })
      }
    )
  })
}
