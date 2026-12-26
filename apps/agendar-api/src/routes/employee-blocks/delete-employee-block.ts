import { eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { employees, employeeTimeBlocks } from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"

export async function deleteEmployeeBlock(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.delete(
      "/blocks/:blockId",
      {
        schema: {
          tags: ["Employee Blocks"],
          summary: "Delete employee time block",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({
            blockId: z.string().uuid(),
          }),
          response: {
            204: z.null(),
            403: z.object({ message: z.string() }),
            404: z.object({ message: z.string() }),
          },
        },
      },
      async (request, reply) => {
        const { blockId } = request.params
        const { establishmentId, actorEmployeeId } =
          await request.getCurrentEstablishmentId()

        const block = await db
          .select({
            id: employeeTimeBlocks.id,
            employeeId: employeeTimeBlocks.employeeId,
          })
          .from(employeeTimeBlocks)
          .where(eq(employeeTimeBlocks.id, blockId))
          .then(res => res[0])

        if (!block) {
          return reply.status(404).send({ message: "Block not found" })
        }

        const employee = await db.query.employees.findFirst({
          where: eq(employees.id, block.employeeId),
        })

        // Profissional logado só mexe nos próprios bloqueios.
        if (
          !employee ||
          employee.establishmentId !== establishmentId ||
          (actorEmployeeId && actorEmployeeId !== employee.id)
        ) {
          return reply.status(403).send({ message: "Unauthorized" })
        }

        await db
          .delete(employeeTimeBlocks)
          .where(eq(employeeTimeBlocks.id, blockId))

        return reply.status(204).send(null)
      }
    )
  })
}
