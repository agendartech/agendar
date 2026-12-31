import { eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { employeeRecurringBlocks, employees } from "@/db/schema"
import { auth } from "@/middlewares/auth"

export async function getEmployeeRecurringBlocks(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.get(
      "/employees/:id/recurring-blocks",
      {
        schema: {
          tags: ["Employee Recurring Blocks"],
          summary: "Get recurring weekly time blocks for employee",
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          response: {
            200: z.array(
              z.object({
                id: z.string().uuid(),
                weekday: z.number(),
                startTime: z.string(),
                endTime: z.string(),
                reason: z.string().nullable(),
              })
            ),
            403: z.object({ message: z.string() }),
          },
        },
      },
      async (request, reply) => {
        const { id: employeeId } = request.params
        const { establishmentId, actorEmployeeId } =
          await request.getCurrentEstablishmentId()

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

        const blocks = await db
          .select()
          .from(employeeRecurringBlocks)
          .where(eq(employeeRecurringBlocks.employeeId, employeeId))

        return reply.send(blocks)
      }
    )
  })
}
