import { and, eq, isNull } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { employees } from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { requireActiveSubscription } from "@/middlewares/require-active-subscription"
import { archiveEmployee } from "@/utils/archive"
import { sendCancellationMessages } from "@/utils/customer-messages"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"
import { BadRequestError } from "../_erros/bad-request-error"

export async function deleteEmployee(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.register(requireActiveSubscription)
    typedApp.delete(
      "/employees/:id",
      {
        schema: {
          tags: ["Employee"],
          summary: "Delete employee",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({
            id: z.string().uuid(),
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()

        const { id: employeeId } = request.params

        const employee = await db.query.employees.findFirst({
          where: and(
            eq(employees.establishmentId, establishmentId),
            eq(employees.id, employeeId),
            isNull(employees.deletedAt)
          ),
        })

        if (!employee) {
          throw new BadRequestError("Employee not found")
        }

        const canceled = await db.transaction(tx =>
          archiveEmployee(tx, employee)
        )

        reply.status(204).send(null)

        sendCancellationMessages(canceled, request.log)
      }
    )
  })
}
