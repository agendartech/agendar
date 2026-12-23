import bcrypt from "bcrypt"
import { and, eq, isNotNull, isNull } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { categories, employees, partners } from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { requireActiveSubscription } from "@/middlewares/require-active-subscription"
import { EMPLOYEE_COLORS } from "@/utils/employee-colors"
import { EMPLOYEE_AREAS } from "@/utils/employee-permissions"
import { syncEmployeeSalary } from "@/utils/payroll"
import { centsToReais } from "@/utils/price"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"
import { optionalMoneySchema } from "@/utils/schemas/money"
import { BadRequestError } from "../_erros/bad-request-error"

export async function updateEmployee(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.register(requireActiveSubscription)
    typedApp.put(
      "/employees/:id",
      {
        schema: {
          tags: ["Employee"],
          summary: "Update employee",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({
            id: z.string().uuid(),
          }),
          body: z.object({
            name: z.string().optional(),
            email: z.string().email().optional(),
            password: z.string().min(8).max(100).optional(),
            phone: z.string().optional(),
            address: z.string().optional(),
            biography: z.string().optional(),
            avatarUrl: z.string().optional(),
            color: z.enum(EMPLOYEE_COLORS).optional(),
            permissions: z.array(z.enum(EMPLOYEE_AREAS)).optional(),
            active: z.boolean().optional(),
            salary: optionalMoneySchema,
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()

        const { id: employeeId } = request.params
        const { password, salary, ...inputs } = request.body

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

        if (inputs.email) {
          const normalizedEmail = inputs.email.toLowerCase()

          const existingPartner = await db.query.partners.findFirst({
            where: eq(partners.email, normalizedEmail),
          })

          if (existingPartner) {
            throw new BadRequestError("Este email já está em uso")
          }

          const existingEmployee = await db.query.employees.findFirst({
            where: and(
              eq(employees.email, normalizedEmail),
              isNotNull(employees.password)
            ),
          })

          if (existingEmployee && existingEmployee.id !== employeeId) {
            throw new BadRequestError("Este email já está em uso")
          }

          inputs.email = normalizedEmail
        }

        const updateData: Record<string, unknown> = {
          ...inputs,
        }

        if (password) {
          updateData.password = await bcrypt.hash(password, 10)
        }

        if (salary !== undefined) {
          updateData.salary =
            Number(salary) > 0 ? centsToReais(salary as string) : null
        }

        await db.transaction(async tx => {
          await tx
            .update(employees)
            .set(updateData)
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
