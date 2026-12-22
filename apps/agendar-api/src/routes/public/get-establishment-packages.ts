import { and, asc, eq, inArray, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  customers,
  establishments,
  packageItems,
  packages,
  services,
} from "@/db/schema"
import { getOpenPackages } from "@/utils/package-coverage"
import { reaisToCents } from "@/utils/price"

export async function getEstablishmentPackages(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/:slug/packages",
    {
      schema: {
        tags: ["Public"],
        summary: "Listar pacotes de serviços da loja",
        params: z.object({ slug: z.string() }),
        response: {
          200: z.array(
            z.object({
              id: z.string(),
              name: z.string(),
              description: z.string().nullable(),
              price: z.string(),
              totalServices: z.number(),
              image: z.string().nullable(),
              // Serviços do pacote com a quantidade de cada um.
              items: z.array(
                z.object({ serviceName: z.string(), quantity: z.number() })
              ),
            })
          ),
        },
      },
    },
    async (req, reply) => {
      const { slug } = req.params

      const est = await db.query.establishments.findFirst({
        where: eq(establishments.slug, slug),
        columns: { id: true, packagesEnabled: true },
      })

      if (!est) return reply.status(404).send()
      // Pacotes desligados pelo dono: o link não mostra nenhum.
      if (!est.packagesEnabled) return reply.send([])

      const result = await db
        .select({
          id: packages.id,
          name: packages.name,
          description: packages.description,
          price: packages.price,
          image: packages.image,
          totalServices: sql<number>`COUNT(${packageItems.id})`.mapWith(Number),
        })
        .from(packages)
        .leftJoin(packageItems, eq(packageItems.packageId, packages.id))
        .where(eq(packages.establishmentId, est.id))
        .groupBy(packages.id)
        .orderBy(asc(packages.name))

      const itemRows =
        result.length > 0
          ? await db
              .select({
                packageId: packageItems.packageId,
                serviceName: services.name,
                quantity: packageItems.quantity,
              })
              .from(packageItems)
              .innerJoin(services, eq(packageItems.serviceId, services.id))
              .where(
                inArray(
                  packageItems.packageId,
                  result.map(it => it.id)
                )
              )
              .orderBy(asc(services.name))
          : []

      const data = result.map(it => ({
        ...it,
        price: reaisToCents(it.price),
        items: itemRows
          .filter(row => row.packageId === it.id)
          .map(row => ({
            serviceName: row.serviceName,
            quantity: Number(row.quantity),
          })),
      }))

      return reply.send(data)
    }
  )

  // Serviços que o cliente ainda tem no saldo de pacotes já pagos: o link
  // mostra "Incluso no seu pacote" neles.
  app.withTypeProvider<ZodTypeProvider>().get(
    "/:slug/packages/me",
    {
      schema: {
        tags: ["Public"],
        summary: "Serviços cobertos pelos pacotes do cliente (pelo celular)",
        params: z.object({ slug: z.string() }),
        querystring: z.object({
          phone: z.string().transform(value => value.replace(/\D/g, "")),
        }),
        response: {
          200: z.object({ serviceIds: z.array(z.string()) }),
        },
      },
    },
    async (req, reply) => {
      const est = await db.query.establishments.findFirst({
        where: eq(establishments.slug, req.params.slug),
        columns: { id: true },
      })
      if (!est) return reply.status(404).send()
      const customer = await db.query.customers.findFirst({
        where: and(
          eq(customers.establishmentId, est.id),
          eq(customers.phoneNumber, req.query.phone)
        ),
        columns: { id: true },
      })
      if (!customer) return reply.send({ serviceIds: [] })
      const open = await getOpenPackages(db, customer.id)
      return reply.send({
        serviceIds: [...new Set(open.flatMap(pkg => pkg.serviceIds))],
      })
    }
  )
}
