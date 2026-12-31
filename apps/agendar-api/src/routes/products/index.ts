import { and, asc, eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { establishments, products } from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { centsToReais, reaisToCents } from "@/utils/price"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"

// Preços trafegam em centavos ("1050"), como em /services.
const cents = z.string().regex(/^\d+$/, "Valor em centavos, ex: 1050")

const productSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  image: z.string().nullable(),
  price: z.string(),
  cost: z.string(),
  stock: z.number().int(),
  active: z.boolean(),
})

const productForSaleSchema = productSchema.pick({
  id: true,
  name: true,
  image: true,
  price: true,
  stock: true,
})

const createProductSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().nullish(),
  image: z.string().url().nullish(),
  price: cents,
  cost: cents.default("0"),
  stock: z.number().int().min(0).default(0),
  active: z.boolean().default(true),
})

const updateProductSchema = createProductSchema.partial()

function toFront(product: typeof products.$inferSelect) {
  return {
    id: product.id,
    name: product.name,
    description: product.description,
    image: product.image,
    price: reaisToCents(product.price),
    cost: reaisToCents(product.cost),
    stock: product.stock,
    active: product.active,
  }
}

export async function productsRoutes(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)

    typedApp.get(
      "/products",
      {
        schema: {
          tags: ["Products"],
          summary: "Listar produtos do estabelecimento (com custo e estoque)",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          response: { 200: z.array(productSchema) },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const result = await db.query.products.findMany({
          where: eq(products.establishmentId, establishmentId),
          orderBy: asc(products.name),
        })
        return reply.send(result.map(toFront))
      }
    )

    // Versão sem custo, liberada também ao profissional para lançar na
    // comanda.
    typedApp.get(
      "/products/for-sale",
      {
        schema: {
          tags: ["Products"],
          summary: "Produtos ativos para lançar na comanda",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          response: { 200: z.array(productForSaleSchema) },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const establishment = await db.query.establishments.findFirst({
          where: eq(establishments.id, establishmentId),
          columns: { productsEnabled: true },
        })
        if (!establishment?.productsEnabled) return reply.send([])
        const result = await db.query.products.findMany({
          where: and(
            eq(products.establishmentId, establishmentId),
            eq(products.active, true)
          ),
          orderBy: asc(products.name),
        })
        return reply.send(
          result.map(product => ({
            id: product.id,
            name: product.name,
            image: product.image,
            price: reaisToCents(product.price),
            stock: product.stock,
          }))
        )
      }
    )

    typedApp.get(
      "/products/:id",
      {
        schema: {
          tags: ["Products"],
          summary: "Detalhe do produto",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({ id: z.string().uuid() }),
          response: { 200: productSchema },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const product = await db.query.products.findFirst({
          where: and(
            eq(products.id, request.params.id),
            eq(products.establishmentId, establishmentId)
          ),
        })
        if (!product) throw new BadRequestError("Produto não encontrado")
        return reply.send(toFront(product))
      }
    )

    typedApp.post(
      "/products",
      {
        schema: {
          tags: ["Products"],
          summary: "Cadastrar produto",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          body: createProductSchema,
          response: { 201: z.object({ id: z.string().uuid() }) },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { price, cost, ...data } = request.body
        const [product] = await db
          .insert(products)
          .values({
            ...data,
            establishmentId,
            price: centsToReais(price),
            cost: centsToReais(cost),
          })
          .returning({ id: products.id })
        return reply.status(201).send(product)
      }
    )

    typedApp.put(
      "/products/:id",
      {
        schema: {
          tags: ["Products"],
          summary: "Atualizar produto (inclusive o estoque)",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({ id: z.string().uuid() }),
          body: updateProductSchema,
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { price, cost, ...data } = request.body
        const updated = await db
          .update(products)
          .set({
            ...data,
            ...(price !== undefined && { price: centsToReais(price) }),
            ...(cost !== undefined && { cost: centsToReais(cost) }),
          })
          .where(
            and(
              eq(products.id, request.params.id),
              eq(products.establishmentId, establishmentId)
            )
          )
          .returning({ id: products.id })
        if (updated.length === 0) {
          throw new BadRequestError("Produto não encontrado")
        }
        return reply.status(204).send(null)
      }
    )

    // Apagar não mexe no histórico: product_sales guarda nome e valores.
    typedApp.delete(
      "/products/:id",
      {
        schema: {
          tags: ["Products"],
          summary: "Excluir produto",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({ id: z.string().uuid() }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        await db
          .delete(products)
          .where(
            and(
              eq(products.id, request.params.id),
              eq(products.establishmentId, establishmentId)
            )
          )
        return reply.status(204).send(null)
      }
    )
  })
}
