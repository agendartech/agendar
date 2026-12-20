import { and, eq, gte, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { productSales, products } from "@/db/schema"
import { paymentTypeValues } from "@/db/schema/appointments"
import { auth } from "@/middlewares/auth"
import { requireActiveSubscription } from "@/middlewares/require-active-subscription"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { completeOrUpdateAppointment } from "@/routes/appointments/update-appointment-status"

/**
 * Comanda: conclui de uma vez todos os agendamentos de um cliente no dia.
 * Cada item passa pela mesma conclusão do check-out individual (pacote e
 * fidelidade), tudo numa transação só: ou fecha a comanda inteira, ou nada.
 * Produtos vendidos no salão entram na mesma transação e baixam o estoque.
 */
export async function closeTab(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.register(requireActiveSubscription)
    typedApp.post(
      "/partner/appointments/close-tab",
      {
        schema: {
          tags: ["Appointments"],
          summary: "Fechar comanda (concluir vários agendamentos do cliente)",
          security: [{ bearerAuth: [] }],
          body: z.object({
            items: z
              .array(
                z.object({
                  appointmentId: z.string().uuid(),
                  paymentType: z.enum(paymentTypeValues),
                  paymentAmount: z.string(),
                })
              )
              .min(1),
            products: z
              .array(
                z.object({
                  productId: z.string().uuid(),
                  quantity: z.number().int().min(1),
                })
              )
              .default([]),
            // Forma de pagamento dos produtos (pacote e fidelidade não valem).
            productPaymentType: z
              .enum(paymentTypeValues)
              .exclude(["package", "loyalty"])
              .default("other"),
            paymentNote: z.string().optional(),
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId, employeeId } =
          await request.getCurrentEstablishmentId()
        const {
          items,
          products: soldProducts,
          productPaymentType,
          paymentNote,
        } = request.body

        const ids = new Set(items.map(item => item.appointmentId))
        if (ids.size !== items.length) {
          throw new BadRequestError("Agendamento repetido na comanda")
        }
        const productIds = new Set(soldProducts.map(item => item.productId))
        if (productIds.size !== soldProducts.length) {
          throw new BadRequestError("Produto repetido na comanda")
        }

        await db.transaction(async tx => {
          let customerId: string | null = null
          let saleDate: string | undefined
          for (const item of items) {
            const appointment = await completeOrUpdateAppointment(tx, {
              ...item,
              establishmentId,
              employeeId,
              status: "completed",
              paymentNote,
            })
            if (appointment.status !== "scheduled") {
              throw new BadRequestError(
                "A comanda só fecha agendamentos ainda não concluídos"
              )
            }
            customerId ??= appointment.customerId
            saleDate ??= appointment.date
            if (appointment.customerId !== customerId) {
              throw new BadRequestError(
                "A comanda só junta agendamentos do mesmo cliente"
              )
            }
          }

          for (const item of soldProducts) {
            // Baixa condicional: só passa se ainda houver estoque, o que
            // também segura duas comandas vendendo a última unidade.
            const [product] = await tx
              .update(products)
              .set({ stock: sql`${products.stock} - ${item.quantity}` })
              .where(
                and(
                  eq(products.id, item.productId),
                  eq(products.establishmentId, establishmentId),
                  eq(products.active, true),
                  gte(products.stock, item.quantity)
                )
              )
              .returning()
            if (!product) {
              const existing = await tx.query.products.findFirst({
                where: and(
                  eq(products.id, item.productId),
                  eq(products.establishmentId, establishmentId)
                ),
                columns: { name: true, stock: true, active: true },
              })
              if (!existing || !existing.active) {
                throw new BadRequestError("Produto não encontrado")
              }
              throw new BadRequestError(
                `Estoque insuficiente de ${existing.name} (restam ${existing.stock})`
              )
            }
            await tx.insert(productSales).values({
              establishmentId,
              productId: product.id,
              customerId,
              appointmentId: items[0].appointmentId,
              employeeId: employeeId ?? null,
              productName: product.name,
              quantity: item.quantity,
              unitPrice: product.price,
              unitCost: product.cost,
              paymentType: productPaymentType,
              saleDate,
            })
          }
        })

        return reply.status(204).send()
      }
    )
  })
}
