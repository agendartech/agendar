import { and, eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { appointments } from "@/db/schema/appointments"
import { auth } from "@/middlewares/auth"
import { requireActiveSubscription } from "@/middlewares/require-active-subscription"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { localDayOf } from "@/utils/business-hours"

/**
 * "Pronto": o profissional marca que o serviço foi feito. Não cobra nem
 * conclui o agendamento; só faz o serviço já vir selecionado na comanda.
 */
export async function setServiceDone(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.register(requireActiveSubscription)
    typedApp.patch(
      "/partner/appointments/:id/done",
      {
        schema: {
          tags: ["Appointments"],
          summary: "Marcar (ou desmarcar) o serviço como pronto",
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          body: z.object({ done: z.boolean() }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId, employeeId } =
          await request.getCurrentEstablishmentId()
        const { id } = request.params
        const { done } = request.body

        const appointment = await db.query.appointments.findFirst({
          where: and(
            eq(appointments.id, id),
            eq(appointments.establishmentId, establishmentId),
            employeeId ? eq(appointments.employeeId, employeeId) : undefined
          ),
          columns: { date: true },
        })
        if (!appointment) {
          throw new BadRequestError("Agendamento não encontrado")
        }
        if (done && appointment.date > localDayOf(new Date())) {
          throw new BadRequestError(
            "Só dá para marcar como pronto no dia do atendimento"
          )
        }

        const updated = await db
          .update(appointments)
          .set({ serviceDoneAt: done ? new Date() : null })
          .where(
            and(eq(appointments.id, id), eq(appointments.status, "scheduled"))
          )
          .returning({ id: appointments.id })
        if (updated.length === 0) {
          throw new BadRequestError(
            "Este atendimento já foi concluído ou cancelado"
          )
        }

        return reply.status(204).send(null)
      }
    )
  })
}
