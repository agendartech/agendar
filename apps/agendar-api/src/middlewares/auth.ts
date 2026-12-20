import { and, eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import { fastifyPlugin } from "fastify-plugin"
import { db } from "@/db"
import { employees, establishments } from "@/db/schema"
import { ForbiddenError } from "@/routes/_erros/forbidden-request-error"
import { UnauthorizedError } from "@/routes/_erros/unauthorized-error"
import { employeeCanAccess, seesWholeSalon } from "@/utils/employee-permissions"

// Únicas rotas de partner liberadas ao employee; as de agendamento filtram
// pelo employeeId retornado em getCurrentEstablishmentId.
const EMPLOYEE_ALLOWED_ROUTES = new Set([
  "GET /establishments",
  "GET /establishments/appointments",
  "GET /establishments/appointments/recent",
  "GET /services",
  "GET /products/for-sale",
  "GET /club/coverage",
  "GET /products/sales/customers",
  "GET /products/sales/open",
  "POST /products/sales",
  "POST /products/sales/pay",
  "DELETE /products/sales/:id",
  "POST /partner/appointments/close-tab",
  "GET /check-bonus",
  "PATCH /partner/appointments/:id/cancel",
  "PATCH /partner/appointments/:id/status",
])

export const auth = fastifyPlugin(async (app: FastifyInstance) => {
  app.addHook("preHandler", async request => {
    // Acessos do profissional logado, lidos ao validar a rota.
    let employeePermissions: string[] | null = null
    request.getCurrentPartnerId = async () => {
      try {
        const { sub, role, establishmentId } = await request.jwtVerify<{
          sub: string
          role?: string
          establishmentId?: string
        }>()

        if (role === "employee") {
          if (!establishmentId) {
            throw new UnauthorizedError("Invalid employee token")
          }

          const establishment = await db.query.establishments.findFirst({
            where: eq(establishments.id, establishmentId),
            columns: { ownerId: true },
          })

          if (!establishment) {
            throw new ForbiddenError("Establishment not found")
          }

          const employee = await db.query.employees.findFirst({
            where: and(
              eq(employees.id, sub),
              eq(employees.establishmentId, establishmentId)
            ),
            columns: { id: true, permissions: true },
          })

          if (!employee) {
            throw new UnauthorizedError("Employee not found")
          }

          const url = request.routeOptions.url ?? ""
          const route = `${request.method} ${url}`
          if (
            !EMPLOYEE_ALLOWED_ROUTES.has(route) &&
            !employeeCanAccess(employee.permissions, request.method, url)
          ) {
            throw new ForbiddenError("You do not have access to this resource")
          }
          employeePermissions = employee.permissions

          return establishment.ownerId
        }

        return sub
      } catch (error) {
        if (error instanceof ForbiddenError) throw error
        if (error instanceof UnauthorizedError) throw error
        throw new UnauthorizedError("Invalid token")
      }
    }

    request.getCurrentEstablishmentId = async () => {
      const partnerId = await request.getCurrentPartnerId()
      const token = await request.jwtVerify<{
        sub: string
        role?: string
        establishmentId?: string
      }>()

      // Employee fica preso à filial do token; o header não pode trocá-la.
      if (token.role === "employee" && token.establishmentId) {
        return {
          establishmentId: token.establishmentId,
          partnerId,
          employeeId: seesWholeSalon(employeePermissions)
            ? undefined
            : token.sub,
          actorEmployeeId: token.sub,
        }
      }

      const establishmentId = request.headers["x-establishment-id"] as string

      if (establishmentId) {
        const establishment = await db.query.establishments.findFirst({
          where: and(
            eq(establishments.id, establishmentId),
            eq(establishments.ownerId, partnerId)
          ),
        })
        if (!establishment) {
          throw new ForbiddenError("You do not have access to this resource")
        }

        return { establishmentId: establishment.id, partnerId }
      }
      const establishment = await db.query.establishments.findFirst({
        where: and(eq(establishments.ownerId, partnerId)),
      })
      if (!establishment) {
        throw new ForbiddenError("You do not have access to this resource")
      }
      return { establishmentId: establishment.id, partnerId }
    }
  })
})
