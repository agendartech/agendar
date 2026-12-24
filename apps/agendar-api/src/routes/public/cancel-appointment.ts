import { and, eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { appointments, customers, establishments } from "@/db/schema"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { notifyCanceledAppointment } from "@/utils/notify-canceled-appointment"

export async function cancelAppointmentPublic(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.patch(
      "/:slug/appointments/:id/cancel",
      {
        schema: {
          tags: ["Public"],
          summary: "Cancel appointment (public)",
          params: z.object({
            slug: z.string(),
            id: z.string().uuid(),
          }),
          body: z.object({
            phoneNumber: z.string().min(1, "Telefone é obrigatório"),
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const { slug, id } = request.params
        const { phoneNumber } = request.body

        const [establishment] = await db
          .select()
          .from(establishments)
          .where(eq(establishments.slug, slug))

        if (!establishment) {
          throw new BadRequestError("Estabelecimento não encontrado")
        }

        const [appointment] = await db
          .select({
            appointment: appointments,
            customer: customers,
          })
          .from(appointments)
          .innerJoin(customers, eq(appointments.customerId, customers.id))
          .where(
            and(
              eq(appointments.id, id),
              eq(appointments.establishmentId, establishment.id)
            )
          )

        if (!appointment) {
          throw new BadRequestError("Agendamento não encontrado")
        }

        if (appointment.customer.phoneNumber !== phoneNumber) {
          throw new BadRequestError("Telefone não corresponde ao agendamento")
        }

        if (appointment.appointment.status === "canceled") {
          throw new BadRequestError("Agendamento já foi cancelado")
        }

        const { status, startTime, endTime } = appointment.appointment
        const now = new Date()

        if (status === "completed" || endTime < now) {
          throw new BadRequestError(
            "Não é possível cancelar um agendamento que já passou"
          )
        }

        if (startTime <= now) {
          throw new BadRequestError(
            "Não é possível cancelar um agendamento que já está acontecendo"
          )
        }

        // O status entra na condição: a comanda pode fechar ao mesmo tempo.
        const canceled = await db
          .update(appointments)
          .set({
            status: "canceled",
            canceledAt: now,
            canceledBy: "Cliente, pelo link",
          })
          .where(
            and(eq(appointments.id, id), eq(appointments.status, "scheduled"))
          )
          .returning({ id: appointments.id })
        if (canceled.length === 0) {
          throw new BadRequestError("Este agendamento não pode ser cancelado")
        }

        reply.status(204).send(null)
        notifyCanceledAppointment(id, request.log)
        return reply
      }
    )
  })
}
