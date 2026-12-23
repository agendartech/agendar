import { and, asc, eq, inArray, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  customerServicePackages,
  customers,
  establishments,
  packageItems,
  packages,
  services,
} from "@/db/schema"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { getOpenPackages, getPendingPackages } from "@/utils/package-coverage"
import {
  cancelPendingPackagePurchase,
  createPackagePurchase,
} from "@/utils/package-purchase"
import { assertStorePayment } from "@/utils/payment-account"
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
          404: z.undefined(),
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
        .where(
          and(eq(packages.establishmentId, est.id), eq(packages.active, true))
        )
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

  // Serviços que o cliente ainda tem no saldo de pacotes já pagos (o link
  // mostra "Incluso no seu pacote" neles) e pacotes comprados que aguardam
  // o pagamento no salão.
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
          404: z.undefined(),
          200: z.object({
            serviceIds: z.array(z.string()),
            // Pacotes pagos com saldo: cartão "restam X de Y" nos serviços.
            packages: z.array(
              z.object({
                name: z.string(),
                remaining: z.number(),
                total: z.number(),
                serviceIds: z.array(z.string()),
              })
            ),
            pending: z.array(
              z.object({
                packageId: z.string(),
                name: z.string(),
                // Centavos: cobrado na comanda da primeira sessão.
                price: z.string(),
                serviceIds: z.array(z.string()),
                // Já tem agendamento preso (o valor sai nele).
                booked: z.boolean(),
                // Sessões que o cliente terá ao pagar.
                total: z.number(),
              })
            ),
          }),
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
      if (!customer) {
        return reply.send({ serviceIds: [], packages: [], pending: [] })
      }
      const [open, pending] = await Promise.all([
        getOpenPackages(db, customer.id),
        getPendingPackages(db, customer.id),
      ])
      const definitionIds = [
        ...pending.map(pkg => pkg.servicePackageId),
        ...open.map(pkg => pkg.servicePackageId),
      ]
      const names =
        definitionIds.length > 0
          ? await db
              .select({
                id: packages.id,
                name: packages.name,
                price: packages.price,
              })
              .from(packages)
              .where(inArray(packages.id, definitionIds))
          : []
      return reply.send({
        serviceIds: [...new Set(open.flatMap(pkg => pkg.serviceIds))],
        packages: open.map(pkg => ({
          name:
            names.find(row => row.id === pkg.servicePackageId)?.name ??
            "Pacote",
          remaining: pkg.remainingSessions,
          total: pkg.totalSessions,
          serviceIds: pkg.serviceIds,
        })),
        pending: pending.flatMap(pkg => {
          const info = names.find(row => row.id === pkg.servicePackageId)
          return info
            ? [
                {
                  packageId: info.id,
                  name: info.name,
                  price: reaisToCents(info.price),
                  serviceIds: pkg.serviceIds,
                  booked: pkg.booked,
                  total: pkg.remainingSessions,
                },
              ]
            : []
        }),
      })
    }
  )

  // Comprar pelo link, como a assinatura: acha o cliente pelo celular (ou
  // cadastra) e deixa o pacote aguardando o pagamento no salão.
  app.withTypeProvider<ZodTypeProvider>().post(
    "/:slug/packages/:packageId/buy",
    {
      schema: {
        tags: ["Public"],
        summary: "Comprar um pacote de serviços",
        params: z.object({ slug: z.string(), packageId: z.string().uuid() }),
        body: z.object({
          name: z.string().trim().min(2),
          phone: z
            .string()
            .transform(value => value.replace(/\D/g, ""))
            .pipe(z.string().min(10, "Celular inválido")),
        }),
        response: {
          201: z.object({ id: z.string().uuid() }),
          404: z.undefined(),
        },
      },
    },
    async (req, reply) => {
      const est = await db.query.establishments.findFirst({
        where: eq(establishments.slug, req.params.slug),
        columns: { id: true },
      })
      if (!est) return reply.status(404).send()
      await assertStorePayment(est.id)
      const { name, phone } = req.body
      let customer = await db.query.customers.findFirst({
        where: and(
          eq(customers.establishmentId, est.id),
          eq(customers.phoneNumber, phone)
        ),
        columns: { id: true },
      })
      if (!customer) {
        ;[customer] = await db
          .insert(customers)
          .values({ establishmentId: est.id, name, phoneNumber: phone })
          .returning({ id: customers.id })
      }
      const id = await createPackagePurchase({
        establishmentId: est.id,
        customerId: customer.id,
        packageId: req.params.packageId,
      })
      return reply.status(201).send({ id })
    }
  )

  // O próprio cliente desiste, pelo link, de um pacote que ainda não pagou.
  app.withTypeProvider<ZodTypeProvider>().post(
    "/:slug/packages/:packageId/cancel",
    {
      schema: {
        tags: ["Public"],
        summary: "Cancelar pacote aguardando pagamento",
        params: z.object({ slug: z.string(), packageId: z.string().uuid() }),
        body: z.object({
          phone: z.string().transform(value => value.replace(/\D/g, "")),
        }),
        response: { 204: z.null(), 404: z.undefined() },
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
          eq(customers.phoneNumber, req.body.phone)
        ),
        columns: { id: true },
      })
      const pending = customer
        ? await db.query.customerServicePackages.findFirst({
            where: and(
              eq(customerServicePackages.customerId, customer.id),
              eq(
                customerServicePackages.servicePackageId,
                req.params.packageId
              ),
              eq(customerServicePackages.paid, false)
            ),
            columns: { id: true },
          })
        : undefined
      if (!pending) {
        throw new BadRequestError("Nenhum pacote aguardando pagamento")
      }
      await cancelPendingPackagePurchase(pending.id)
      return reply.status(204).send(null)
    }
  )
}
