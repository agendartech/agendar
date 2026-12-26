import { and, asc, desc, eq, ilike, isNull, or, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { customers, productSales, products } from "@/db/schema"
import { paymentTypeValues } from "@/db/schema/payment-type"
import { auth } from "@/middlewares/auth"
import { requireActiveSubscription } from "@/middlewares/require-active-subscription"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import {
  canSeeCustomerPhone,
  maskCustomerPhone,
} from "@/utils/employee-permissions"
import { reaisToCents } from "@/utils/price"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"
import { payOpenSales, sellProducts } from "./sell-products"

const counterPaymentType = z
  .enum(paymentTypeValues)
  .exclude(["package", "loyalty", "subscription"])
  .default("other")

// Dia da venda no fuso do salão, mandado pelo painel ("YYYY-MM-DD").
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()

const openItemSchema = z.object({
  id: z.string().uuid(),
  productId: z.string().uuid().nullable(),
  productName: z.string(),
  image: z.string().nullable(),
  quantity: z.number().int(),
  unitPrice: z.string(),
})

/**
 * Venda de produto no balcão: o atendente escolhe o cliente e os produtos e
 * lança na comanda (fica em aberto até a comanda fechar) ou recebe na hora.
 * O estoque baixa já no lançamento (menos no que o próprio cliente lançou
 * pelo link, que baixa ao receber).
 */
export async function productSalesRoutes(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.register(requireActiveSubscription)

    // Busca enxuta de clientes (nome e telefone), liberada ao profissional.
    typedApp.get(
      "/products/sales/customers",
      {
        schema: {
          tags: ["Products"],
          summary: "Buscar cliente para a venda",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          querystring: z.object({ search: z.string().trim().optional() }),
          response: {
            200: z.array(
              z.object({
                id: z.string().uuid(),
                name: z.string(),
                phoneNumber: z.string(),
              })
            ),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId, employeePermissions } =
          await request.getCurrentEstablishmentId()
        const showPhone = canSeeCustomerPhone(employeePermissions)
        const search = request.query.search
        const digits = search?.replace(/\D/g, "")
        // Sem ver o celular, só acha por ele quem já sabe o número inteiro.
        const searchPhone = digits && (showPhone || digits.length >= 10)
        const result = await db
          .select({
            id: customers.id,
            name: customers.name,
            phoneNumber: customers.phoneNumber,
          })
          .from(customers)
          .where(
            and(
              eq(customers.establishmentId, establishmentId),
              isNull(customers.deletedAt),
              search
                ? or(
                    ilike(customers.name, `%${search}%`),
                    searchPhone
                      ? ilike(customers.phoneNumber, `%${digits}%`)
                      : undefined
                  )
                : undefined
            )
          )
          .orderBy(asc(customers.name))
          .limit(30)
        return reply.send(
          showPhone
            ? result
            : result.map(customer => ({
                ...customer,
                phoneNumber: maskCustomerPhone(customer.phoneNumber),
              }))
        )
      }
    )

    typedApp.post(
      "/products/sales",
      {
        schema: {
          tags: ["Products"],
          summary: "Vender produtos (lançar na comanda ou receber na hora)",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          body: z.object({
            customerId: z.string().uuid().nullish(),
            items: z
              .array(
                z.object({
                  productId: z.string().uuid(),
                  quantity: z.number().int().min(1),
                })
              )
              .min(1),
            // false = lança na comanda do cliente para pagar depois.
            paid: z.boolean(),
            paymentType: counterPaymentType,
            date: day,
          }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId, actorEmployeeId: employeeId } =
          await request.getCurrentEstablishmentId()
        const { customerId, items, paid, paymentType, date } = request.body

        if (!paid && !customerId) {
          throw new BadRequestError("Escolha o cliente para lançar na comanda")
        }
        if (customerId) {
          const customer = await db.query.customers.findFirst({
            where: and(
              eq(customers.id, customerId),
              eq(customers.establishmentId, establishmentId),
              isNull(customers.deletedAt)
            ),
            columns: { id: true },
          })
          if (!customer) throw new BadRequestError("Cliente não encontrado")
        }

        await db.transaction(tx =>
          sellProducts(tx, {
            establishmentId,
            items,
            customerId: customerId ?? null,
            employeeId,
            paymentType,
            paid,
            saleDate: date,
          })
        )
        return reply.status(204).send(null)
      }
    )

    typedApp.get(
      "/products/sales/open",
      {
        schema: {
          tags: ["Products"],
          summary: "Produtos lançados na comanda do cliente e ainda não pagos",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          querystring: z.object({ customerId: z.string().uuid() }),
          response: { 200: z.array(openItemSchema) },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const rows = await db
          .select({
            id: productSales.id,
            productId: productSales.productId,
            productName: productSales.productName,
            image: products.image,
            quantity: productSales.quantity,
            unitPrice: productSales.unitPrice,
          })
          .from(productSales)
          .leftJoin(products, eq(productSales.productId, products.id))
          .where(
            and(
              eq(productSales.establishmentId, establishmentId),
              eq(productSales.customerId, request.query.customerId),
              eq(productSales.paid, false)
            )
          )
          .orderBy(desc(productSales.createdAt))
        return reply.send(
          rows.map(row => ({
            ...row,
            image: row.image ?? null,
            unitPrice: reaisToCents(row.unitPrice),
          }))
        )
      }
    )

    // Tira da comanda um item ainda não pago e devolve o que saiu do estoque.
    typedApp.delete(
      "/products/sales/:id",
      {
        schema: {
          tags: ["Products"],
          summary: "Remover produto lançado na comanda",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({ id: z.string().uuid() }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        await db.transaction(async tx => {
          const [sale] = await tx
            .delete(productSales)
            .where(
              and(
                eq(productSales.id, request.params.id),
                eq(productSales.establishmentId, establishmentId),
                eq(productSales.paid, false)
              )
            )
            .returning()
          if (!sale) {
            throw new BadRequestError("Item não está em aberto na comanda")
          }
          if (sale.productId && sale.stockTaken) {
            await tx
              .update(products)
              .set({ stock: sql`${products.stock} + ${sale.quantity}` })
              .where(eq(products.id, sale.productId))
          }
        })
        return reply.status(204).send(null)
      }
    )

    // Cliente sem agendamento: paga no balcão o que está na comanda.
    typedApp.post(
      "/products/sales/pay",
      {
        schema: {
          tags: ["Products"],
          summary: "Receber os produtos em aberto na comanda do cliente",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          body: z.object({
            customerId: z.string().uuid(),
            paymentType: counterPaymentType,
            date: day,
          }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { customerId, paymentType, date } = request.body
        const paidCount = await db.transaction(tx =>
          payOpenSales(tx, {
            establishmentId,
            customerId,
            paymentType,
            saleDate: date,
          })
        )
        if (paidCount === 0) {
          throw new BadRequestError("Nada em aberto na comanda deste cliente")
        }
        return reply.status(204).send(null)
      }
    )
  })
}
