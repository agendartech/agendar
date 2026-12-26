import { and, eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { appointments } from "@/db/schema"
import { paymentTypeValues } from "@/db/schema/appointments"
import { auth } from "@/middlewares/auth"
import { requireActiveSubscription } from "@/middlewares/require-active-subscription"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { ForbiddenError } from "@/routes/_erros/forbidden-request-error"
import { completeOrUpdateAppointment } from "@/routes/appointments/update-appointment-status"
import { findPendingMembership, registerClubPayment } from "@/routes/club"
import { getClubCoverage } from "@/routes/club/coverage"
import { payOpenSales, sellProducts } from "@/routes/products/sell-products"
import { canSellProducts } from "@/utils/employee-permissions"
import { paymentAmountSchema } from "@/utils/schemas/money"

/**
 * Comanda: conclui de uma vez todos os agendamentos de um cliente no dia.
 * Cada item passa pela mesma conclusão do check-out individual (pacote e
 * fidelidade), tudo numa transação só: ou fecha a comanda inteira, ou nada.
 * Produtos vendidos no salão entram na mesma transação e baixam o estoque;
 * os que já estavam lançados na comanda (venda no balcão ou
 * pelo próprio cliente no link) são pagos junto.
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
                  paymentAmount: paymentAmountSchema,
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
              .exclude(["package", "loyalty", "subscription"])
              .default("other"),
            paymentNote: z.string().optional(),
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const {
          establishmentId,
          employeeId,
          actorEmployeeId,
          employeePermissions,
        } = await request.getCurrentEstablishmentId()
        const {
          items,
          products: soldProducts,
          productPaymentType,
          paymentNote,
        } = request.body

        // O que já estava lançado na comanda é recebido de qualquer forma.
        if (soldProducts.length > 0 && !canSellProducts(employeePermissions)) {
          throw new ForbiddenError(
            "Você não tem permissão para vender produtos"
          )
        }

        const ids = new Set(items.map(item => item.appointmentId))
        if (ids.size !== items.length) {
          throw new BadRequestError("Agendamento repetido na comanda")
        }

        await db.transaction(async tx => {
          // Assinatura aguardando o primeiro pagamento: a comanda cobra a
          // mensalidade (com a forma de pagamento da comanda) e ativa a
          // assinatura antes de concluir os serviços cobertos por ela.
          if (items.some(item => item.paymentType === "subscription")) {
            const [first] = await tx
              .select({
                customerId: appointments.customerId,
                date: appointments.date,
              })
              .from(appointments)
              .where(
                and(
                  eq(appointments.id, items[0].appointmentId),
                  eq(appointments.establishmentId, establishmentId)
                )
              )
            if (first) {
              const active = await getClubCoverage(tx, {
                establishmentId,
                customerId: first.customerId,
                day: first.date,
              })
              const pending = active
                ? null
                : await findPendingMembership(tx, {
                    establishmentId,
                    customerId: first.customerId,
                  })
              if (pending) {
                await registerClubPayment(tx, {
                  establishmentId,
                  membershipId: pending.id,
                  paymentType: productPaymentType,
                  date: first.date,
                })
              }
            }
          }

          let customerId: string | null = null
          let saleDate: string | undefined
          for (const item of items) {
            const appointment = await completeOrUpdateAppointment(tx, {
              ...item,
              establishmentId,
              employeeId,
              status: "completed",
              tabIds: [...ids],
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

          await sellProducts(tx, {
            establishmentId,
            items: soldProducts,
            customerId,
            appointmentId: items[0].appointmentId,
            employeeId: actorEmployeeId,
            paymentType: productPaymentType,
            paid: true,
            saleDate,
          })

          // Produtos lançados antes na comanda (balcão ou link) são pagos
          // agora, com a mesma forma de pagamento.
          if (customerId) {
            await payOpenSales(tx, {
              establishmentId,
              customerId,
              paymentType: productPaymentType,
              appointmentId: items[0].appointmentId,
              saleDate,
            })
          }
        })

        return reply.status(204).send(null)
      }
    )
  })
}
