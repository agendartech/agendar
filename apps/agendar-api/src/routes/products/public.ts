import { and, asc, count, desc, eq, gt } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { customers, establishments, productSales, products } from "@/db/schema"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { reaisToCents } from "@/utils/price"
import { sellProducts } from "./sell-products"

const phone = z
  .string()
  .transform(value => value.replace(/\D/g, ""))
  .refine(value => value.length >= 10, "Celular inválido")

/** Itens em aberto por cliente, para ninguém encher a comanda pelo link. */
const MAX_OPEN_ITEMS = 30

async function findEstablishment(slug: string) {
  const establishment = await db.query.establishments.findFirst({
    where: eq(establishments.slug, slug),
    columns: { id: true, productsEnabled: true },
  })
  if (!establishment) throw new BadRequestError("Loja não encontrada")
  return establishment
}

/**
 * Produtos no link público (prefixo /public): o cliente vê os produtos à
 * venda e lança na própria comanda, identificado pelo celular. Os itens
 * ficam em aberto (paid=false) e são pagos no salão, como os que o
 * atendente lança. Como a rota não tem login, o lançamento não mexe no
 * estoque: a baixa acontece quando o salão recebe, e o atendente pode tirar
 * o item antes disso.
 */
export async function publicProductsRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>()

  typedApp.get(
    "/:slug/products",
    {
      schema: {
        tags: ["Public"],
        summary: "Produtos à venda da loja (ativos e com estoque)",
        params: z.object({ slug: z.string() }),
        response: {
          200: z.array(
            z.object({
              id: z.string().uuid(),
              name: z.string(),
              description: z.string().nullable(),
              image: z.string().nullable(),
              /** Centavos. */
              price: z.string(),
              stock: z.number().int(),
            })
          ),
        },
      },
    },
    async (request, reply) => {
      const { id: establishmentId, productsEnabled } = await findEstablishment(
        request.params.slug
      )
      if (!productsEnabled) return reply.send([])
      const rows = await db
        .select({
          id: products.id,
          name: products.name,
          description: products.description,
          image: products.image,
          price: products.price,
          stock: products.stock,
        })
        .from(products)
        .where(
          and(
            eq(products.establishmentId, establishmentId),
            eq(products.active, true),
            gt(products.stock, 0)
          )
        )
        .orderBy(asc(products.name))
      return reply.send(
        rows.map(row => ({ ...row, price: reaisToCents(row.price) }))
      )
    }
  )

  typedApp.get(
    "/:slug/products/tab",
    {
      schema: {
        tags: ["Public"],
        summary: "Produtos em aberto na comanda do cliente (pelo celular)",
        params: z.object({ slug: z.string() }),
        querystring: z.object({ phone }),
        response: {
          200: z.array(
            z.object({
              id: z.string().uuid(),
              productName: z.string(),
              image: z.string().nullable(),
              quantity: z.number().int(),
              /** Centavos. */
              unitPrice: z.string(),
            })
          ),
        },
      },
    },
    async (request, reply) => {
      const { id: establishmentId } = await findEstablishment(
        request.params.slug
      )
      const customer = await db.query.customers.findFirst({
        where: and(
          eq(customers.establishmentId, establishmentId),
          eq(customers.phoneNumber, request.query.phone)
        ),
        columns: { id: true },
      })
      if (!customer) return reply.send([])
      const rows = await db
        .select({
          id: productSales.id,
          productName: productSales.productName,
          image: products.image,
          quantity: productSales.quantity,
          unitPrice: productSales.unitPrice,
        })
        .from(productSales)
        .leftJoin(products, eq(products.id, productSales.productId))
        .where(
          and(
            eq(productSales.establishmentId, establishmentId),
            eq(productSales.customerId, customer.id),
            eq(productSales.paid, false)
          )
        )
        .orderBy(desc(productSales.createdAt))
      return reply.send(
        rows.map(row => ({ ...row, unitPrice: reaisToCents(row.unitPrice) }))
      )
    }
  )

  typedApp.post(
    "/:slug/products/tab",
    {
      schema: {
        tags: ["Public"],
        summary: "Cliente lança produtos na própria comanda",
        params: z.object({ slug: z.string() }),
        body: z.object({
          name: z.string().trim().min(2),
          phone,
          items: z
            .array(
              z.object({
                productId: z.string().uuid(),
                quantity: z.number().int().min(1).max(20),
              })
            )
            .min(1)
            .max(30),
          // Dia da comanda no fuso do cliente ("YYYY-MM-DD").
          date: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .optional(),
        }),
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      const { id: establishmentId, productsEnabled } = await findEstablishment(
        request.params.slug
      )
      if (!productsEnabled) {
        throw new BadRequestError("Esta loja não está vendendo produtos")
      }
      const { name, phone: phoneNumber, items, date } = request.body
      let customer = await db.query.customers.findFirst({
        where: and(
          eq(customers.establishmentId, establishmentId),
          eq(customers.phoneNumber, phoneNumber)
        ),
        columns: { id: true },
      })
      if (!customer) {
        ;[customer] = await db
          .insert(customers)
          .values({ establishmentId, name, phoneNumber })
          .returning({ id: customers.id })
      }
      const customerId = customer.id
      const [open] = await db
        .select({ total: count() })
        .from(productSales)
        .where(
          and(
            eq(productSales.establishmentId, establishmentId),
            eq(productSales.customerId, customerId),
            eq(productSales.paid, false)
          )
        )
      if (open.total + items.length > MAX_OPEN_ITEMS) {
        throw new BadRequestError(
          "Sua comanda já tem muitos produtos. Fale com o estabelecimento."
        )
      }
      await db.transaction(tx =>
        sellProducts(tx, {
          establishmentId,
          items,
          customerId,
          employeeId: null,
          paymentType: "other",
          paid: false,
          takeStock: false,
          saleDate: date,
        })
      )
      return reply.status(204).send(null)
    }
  )
}
