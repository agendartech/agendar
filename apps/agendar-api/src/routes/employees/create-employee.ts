import bcrypt from "bcrypt"
import { and, eq, isNotNull } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { employees, partners } from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { requireActiveSubscription } from "@/middlewares/require-active-subscription"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { EMPLOYEE_AREAS, sanitizeAreas } from "@/utils/employee-permissions"
import { syncEmployeeSalary } from "@/utils/payroll"
import { centsToReais } from "@/utils/price"
import { employeeSchema } from "@/utils/schemas/employees"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"
import { optionalMoneySchema } from "@/utils/schemas/money"

export async function createEmployee(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.register(requireActiveSubscription)
    typedApp.post(
      "/employees",
      {
        schema: {
          tags: ["Employee"],
          summary: "Create employee",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          body: employeeSchema.omit({ id: true }).extend({
            email: z.string().email(),
            password: z.string().min(8).max(100),
            permissions: z.array(z.enum(EMPLOYEE_AREAS)).default([]),
            salary: optionalMoneySchema,
          }),
          response: {
            201: z.object({ employeeId: z.string() }),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()

        const { password, salary, ...data } = request.body
        const normalizedEmail = data.email.toLowerCase()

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

        if (existingEmployee) {
          throw new BadRequestError("Este email já está em uso")
        }

        const hashedPassword = await bcrypt.hash(password, 10)

        const employee = await db.transaction(async tx => {
          const [created] = await tx
            .insert(employees)
            .values({
              ...data,
              email: normalizedEmail,
              password: hashedPassword,
              permissions: sanitizeAreas(data.permissions),
              salary:
                Number(salary) > 0 ? centsToReais(salary as string) : null,
              establishmentId,
            })
            .returning({ id: employees.id })
          await syncEmployeeSalary(tx, created.id)
          return created
        })

        return reply.status(201).send({ employeeId: employee.id })
      }
    )
  })
}
