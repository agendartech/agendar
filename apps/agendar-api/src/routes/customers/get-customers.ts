import { and, asc, eq, isNull, like, max, min, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  appointments,
  clubPayments,
  customers,
  productSales,
} from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { customerSchema } from "@/utils/schemas/customers"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"

export async function getCustomers(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.get(
      "/customers",
      {
        schema: {
          tags: ["Customer"],
          summary: "Get establishment customers",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          response: {
            201: z.array(
              customerSchema.extend({
                // Resumo como no PedeA: atendimentos concluídos, quanto já
                // gastou (serviços + produtos, em centavos) e as datas.
                visits: z.number(),
                spentCents: z.number(),
                lastVisit: z.string().nullable(),
                nextAppointment: z.string().nullable(),
              })
            ),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()

        const result = await db.query.customers.findMany({
          where: and(
            eq(customers.establishmentId, establishmentId),
            isNull(customers.deletedAt)
          ),
          columns: {
            id: true,
            name: true,
            phoneNumber: true,
            email: true,
            birthDate: true,
            address: true,
            cpf: true,
            notes: true,
            city: true,
            state: true,
          },
          orderBy: asc(customers.name),
        })

        const [visits, upcoming, products, packagePayments] = await Promise.all(
          [
            db
              .select({
                customerId: appointments.customerId,
                visits: sql<string>`COUNT(*)`,
                spent: sql<string>`COALESCE(SUM(${appointments.paymentAmount}), 0)`,
                lastVisit: max(appointments.date),
              })
              .from(appointments)
              .where(
                and(
                  eq(appointments.establishmentId, establishmentId),
                  eq(appointments.status, "completed")
                )
              )
              .groupBy(appointments.customerId),
            db
              .select({
                customerId: appointments.customerId,
                next: min(appointments.startTime),
              })
              .from(appointments)
              .where(
                and(
                  eq(appointments.establishmentId, establishmentId),
                  eq(appointments.status, "scheduled"),
                  sql`${appointments.startTime} >= now()`
                )
              )
              .groupBy(appointments.customerId),
            db
              .select({
                customerId: productSales.customerId,
                spent: sql<string>`COALESCE(SUM(${productSales.quantity} * ${productSales.unitPrice}), 0)`,
              })
              .from(productSales)
              .where(
                and(
                  eq(productSales.establishmentId, establishmentId),
                  eq(productSales.paid, true)
                )
              )
              .groupBy(productSales.customerId),
            // Pacotes pagos ficam em club_payments (utils/package-purchase.ts).
            db
              .select({
                customerId: clubPayments.customerId,
                spent: sql<string>`COALESCE(SUM(${clubPayments.amount}), 0)`,
              })
              .from(clubPayments)
              .where(
                and(
                  eq(clubPayments.establishmentId, establishmentId),
                  isNull(clubPayments.membershipId),
                  like(clubPayments.planName, "Pacote: %")
                )
              )
              .groupBy(clubPayments.customerId),
          ]
        )

        const toCents = (reais: string | null | undefined) =>
          Math.round(Number.parseFloat(reais ?? "0") * 100)
        const visitsBy = new Map(visits.map(row => [row.customerId, row]))
        const nextBy = new Map(upcoming.map(row => [row.customerId, row.next]))
        const productsBy = new Map(
          products.map(row => [row.customerId, toCents(row.spent)])
        )
        const packagesBy = new Map(
          packagePayments.map(row => [row.customerId, toCents(row.spent)])
        )

        return reply.status(201).send(
          result.map(customer => {
            const stats = visitsBy.get(customer.id)
            const next = nextBy.get(customer.id)
            return {
              ...customer,
              visits: Number(stats?.visits ?? 0),
              spentCents:
                toCents(stats?.spent) +
                (productsBy.get(customer.id) ?? 0) +
                (packagesBy.get(customer.id) ?? 0),
              lastVisit: stats?.lastVisit ?? null,
              nextAppointment: next ? new Date(next).toISOString() : null,
            }
          })
        )
      }
    )
  })
}
