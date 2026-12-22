import { and, count, desc, eq, gt, or } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  appointments,
  customerServicePackages,
  customers,
  packages,
} from "@/db/schema"
import { paymentTypeValues } from "@/db/schema/payment-type"
import { auth } from "@/middlewares/auth"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import {
  createPackagePurchase,
  payPackagePurchase,
} from "@/utils/package-purchase"
import { reaisToCents } from "@/utils/price"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Formato YYYY-MM-DD")

const purchaseSchema = z.object({
  id: z.string().uuid(),
  paid: z.boolean(),
  remainingSessions: z.number().int(),
  totalSessions: z.number().int(),
  purchasedAt: z.date(),
  expiresAt: z.date().nullable(),
  customer: z.object({
    id: z.string().uuid(),
    name: z.string(),
    phoneNumber: z.string(),
  }),
  package: z.object({
    id: z.string().uuid(),
    name: z.string(),
    // Centavos ("10000" = R$ 100,00).
    price: z.string(),
  }),
})

/**
 * Pacotes vendidos aos clientes, no mesmo fluxo da assinatura: compra fica
 * aguardando pagamento, o dono registra o pagamento e o pacote é ativado.
 */
export async function packagePurchasesRoutes(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)

    // Aguardando pagamento e ativos com saldo (os já usados saem da lista).
    typedApp.get(
      "/packages/purchases",
      {
        schema: {
          tags: ["Package"],
          summary: "Pacotes vendidos aos clientes",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          response: { 200: z.array(purchaseSchema) },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const rows = await db
          .select({
            id: customerServicePackages.id,
            paid: customerServicePackages.paid,
            remainingSessions: customerServicePackages.remainingSessions,
            totalSessions: customerServicePackages.totalSessions,
            purchasedAt: customerServicePackages.purchasedAt,
            expiresAt: customerServicePackages.expiresAt,
            customerId: customers.id,
            customerName: customers.name,
            customerPhone: customers.phoneNumber,
            packageId: packages.id,
            packageName: packages.name,
            packagePrice: packages.price,
          })
          .from(customerServicePackages)
          .innerJoin(
            packages,
            eq(customerServicePackages.servicePackageId, packages.id)
          )
          .innerJoin(
            customers,
            eq(customerServicePackages.customerId, customers.id)
          )
          .where(
            and(
              eq(packages.establishmentId, establishmentId),
              or(
                eq(customerServicePackages.paid, false),
                gt(customerServicePackages.remainingSessions, 0)
              )
            )
          )
          .orderBy(
            customerServicePackages.paid,
            desc(customerServicePackages.purchasedAt)
          )
        return reply.send(
          rows.map(row => ({
            id: row.id,
            paid: row.paid,
            remainingSessions: row.remainingSessions,
            totalSessions: row.totalSessions,
            purchasedAt: row.purchasedAt,
            expiresAt: row.expiresAt,
            customer: {
              id: row.customerId,
              name: row.customerName,
              phoneNumber: row.customerPhone,
            },
            package: {
              id: row.packageId,
              name: row.packageName,
              price: reaisToCents(row.packagePrice),
            },
          }))
        )
      }
    )

    // O dono vende o pacote no salão (fica aguardando o pagamento).
    typedApp.post(
      "/packages/purchases",
      {
        schema: {
          tags: ["Package"],
          summary: "Vender pacote a um cliente",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          body: z.object({
            customerId: z.string().uuid(),
            packageId: z.string().uuid(),
          }),
          response: { 201: z.object({ id: z.string().uuid() }) },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const id = await createPackagePurchase({
          establishmentId,
          ...request.body,
        })
        return reply.status(201).send({ id })
      }
    )

    typedApp.post(
      "/packages/purchases/:id/payments",
      {
        schema: {
          tags: ["Package"],
          summary: "Registrar pagamento do pacote (ativa o pacote)",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            paymentType: z
              .enum(paymentTypeValues)
              .exclude(["package", "loyalty", "subscription"]),
            date: day,
          }),
          response: { 200: z.object({ linked: z.number().int() }) },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const result = await payPackagePurchase({
          establishmentId,
          purchaseId: request.params.id,
          ...request.body,
        })
        return reply.send(result)
      }
    )

    // Só compra ainda não paga e sem agendamento preso a ela.
    typedApp.delete(
      "/packages/purchases/:id",
      {
        schema: {
          tags: ["Package"],
          summary: "Cancelar pacote aguardando pagamento",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({ id: z.string().uuid() }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const [purchase] = await db
          .select({
            id: customerServicePackages.id,
            paid: customerServicePackages.paid,
          })
          .from(customerServicePackages)
          .innerJoin(
            packages,
            eq(customerServicePackages.servicePackageId, packages.id)
          )
          .where(
            and(
              eq(customerServicePackages.id, request.params.id),
              eq(packages.establishmentId, establishmentId)
            )
          )
        if (!purchase) throw new BadRequestError("Pacote não encontrado")
        if (purchase.paid) {
          throw new BadRequestError("Pacote já pago não pode ser cancelado")
        }
        const [linked] = await db
          .select({ total: count() })
          .from(appointments)
          .where(eq(appointments.customerServicePackageId, purchase.id))
        if (linked.total > 0) {
          throw new BadRequestError(
            "Este pacote tem agendamento ligado a ele. Feche pela comanda."
          )
        }
        await db
          .delete(customerServicePackages)
          .where(eq(customerServicePackages.id, purchase.id))
        return reply.status(204).send()
      }
    )
  })
}
