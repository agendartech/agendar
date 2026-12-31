import { and, eq, isNull } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { categories, employees } from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { requireActiveSubscription } from "@/middlewares/require-active-subscription"
import { syncEmployeeSalary } from "@/utils/payroll"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"
import { BadRequestError } from "../_erros/bad-request-error"

export async function UpdateEmployeeStatus(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.register(requireActiveSubscription)
    typedApp.patch(
      "/employees/:id",
      {
        schema: {
          tags: ["Employee"],
          summary: "Update employee status",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({
            id: z.string().uuid(),
          }),
          body: z.object({
            active: z.boolean(),
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()

        const { id: employeeId } = request.params
        const { active } = request.body

        const employee = await db.query.employees.findFirst({
          where: and(
            eq(categories.establishmentId, establishmentId),
            eq(employees.id, employeeId),
            isNull(employees.deletedAt)
          ),
          columns: {
            id: true,
            name: true,
          },
        })

        if (!employee) {
          throw new BadRequestError("Employee not found")
        }

        await db.transaction(async tx => {
          await tx
            .update(employees)
            .set({
              active: active,
            })
            .where(
              and(
                eq(employees.id, employeeId),
                eq(employees.establishmentId, establishmentId)
              )
            )
          await syncEmployeeSalary(tx, employeeId)
        })

        return reply.status(204).send(null)
      }
    )
  })
}
