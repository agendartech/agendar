import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { paymentTypeValues } from "@/db/schema/appointments"
import { auth } from "@/middlewares/auth"
import { requireActiveSubscription } from "@/middlewares/require-active-subscription"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { completeOrUpdateAppointment } from "@/routes/appointments/update-appointment-status"

/**
 * Comanda: conclui de uma vez todos os agendamentos de um cliente no dia.
 * Cada item passa pela mesma conclusão do check-out individual (pacote e
 * fidelidade), tudo numa transação só: ou fecha a comanda inteira, ou nada.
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
        const { items, paymentNote } = request.body

        const ids = new Set(items.map(item => item.appointmentId))
        if (ids.size !== items.length) {
          throw new BadRequestError("Agendamento repetido na comanda")
        }

        await db.transaction(async tx => {
          let customerId: string | null = null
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
            if (appointment.customerId !== customerId) {
              throw new BadRequestError(
                "A comanda só junta agendamentos do mesmo cliente"
              )
            }
          }
        })

        return reply.status(204).send()
      }
    )
  })
}
