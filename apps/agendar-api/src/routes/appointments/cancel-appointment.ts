import { and, eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { appointments } from "@/db/schema/appointments"
import { auth } from "@/middlewares/auth"
import { requireActiveSubscription } from "@/middlewares/require-active-subscription"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { sendCancellationMessages } from "@/utils/customer-messages"
import { operatorName } from "@/utils/operator-name"

export async function cancelAppointment(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.register(requireActiveSubscription)
    typedApp.patch(
      "/partner/appointments/:id/cancel",
      {
        schema: {
          tags: ["Appointments"],
          summary: "Cancel appointment",
          security: [{ bearerAuth: [] }],
          params: z.object({
            id: z.string().uuid(),
          }),
          body: z.object({
            reason: z.string().trim().min(1, "Informe o motivo").max(500),
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId, partnerId, employeeId, actorEmployeeId } =
          await request.getCurrentEstablishmentId()
        const { id } = request.params
        const { reason } = request.body

        const [appointment] = await db
          .select()
          .from(appointments)
          .where(
            and(
              eq(appointments.id, id),
              eq(appointments.establishmentId, establishmentId),
              employeeId ? eq(appointments.employeeId, employeeId) : undefined
            )
          )

        if (!appointment) {
          throw new BadRequestError("Agendamento não encontrado")
        }

        if (appointment.status === "canceled") {
          throw new BadRequestError("Agendamento já foi cancelado")
        }

        // Concluído já entrou no caixa, no pacote e na fidelidade. Agendado
        // que já passou pode: é o cliente que faltou.
        const canceled = await db
          .update(appointments)
          .set({
            status: "canceled",
            canceledAt: new Date(),
            canceledBy: await operatorName(partnerId, actorEmployeeId),
            cancelReason: reason,
          })
          .where(
            and(eq(appointments.id, id), eq(appointments.status, "scheduled"))
          )
          .returning({ id: appointments.id })
        if (canceled.length === 0) {
          throw new BadRequestError(
            "Não é possível cancelar um atendimento já concluído"
          )
        }

        reply.status(204).send(null)

        // O motivo é interno: não vai na mensagem.
        sendCancellationMessages([id], request.log)
      }
    )
  })
}
