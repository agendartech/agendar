import { and, eq, isNull } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import { fastifyPlugin } from "fastify-plugin"
import { db } from "@/db"
import { employees } from "@/db/schema"
import { ForbiddenError } from "@/routes/_erros/forbidden-request-error"
import { UnauthorizedError } from "@/routes/_erros/unauthorized-error"
import { employeeCanAccess } from "@/utils/employee-permissions"

// Perfil é sempre liberado; agenda e ganhos dependem das permissões.
const ALWAYS_ALLOWED = new Set(["GET /employee/me"])

export const employeeAuth = fastifyPlugin(async (app: FastifyInstance) => {
  app.addHook("preHandler", async request => {
    request.getCurrentEmployeeId = async () => {
      try {
        const { sub, role } = await request.jwtVerify<{
          sub: string
          role?: string
        }>()

        if (role !== "employee") {
          throw new ForbiddenError("Only employees can access this resource")
        }

        return sub
      } catch (error) {
        if (error instanceof ForbiddenError) throw error
        throw new UnauthorizedError("Invalid token")
      }
    }

    request.getCurrentEmployeeEstablishmentId = async () => {
      try {
        const { sub, role, establishmentId } = await request.jwtVerify<{
          sub: string
          role?: string
          establishmentId?: string
        }>()

        if (role !== "employee" || !establishmentId) {
          throw new ForbiddenError("Only employees can access this resource")
        }

        let employeePermissions: string[] = []
        const url = request.routeOptions.url ?? ""
        if (!ALWAYS_ALLOWED.has(`${request.method} ${url}`)) {
          const employee = await db.query.employees.findFirst({
            where: and(
              eq(employees.id, sub),
              eq(employees.establishmentId, establishmentId),
              isNull(employees.deletedAt)
            ),
            columns: { permissions: true },
          })
          if (
            !employee ||
            !employeeCanAccess(employee.permissions, request.method, url)
          ) {
            throw new ForbiddenError("You do not have access to this resource")
          }
          employeePermissions = employee.permissions
        }

        return { employeeId: sub, establishmentId, employeePermissions }
      } catch (error) {
        if (error instanceof ForbiddenError) throw error
        throw new UnauthorizedError("Invalid token")
      }
    }
  })
})
