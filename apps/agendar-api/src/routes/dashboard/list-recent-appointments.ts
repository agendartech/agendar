import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { and, desc, eq, gt, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { appointments, customers, employees, services } from "@/db/schema"
import { auth } from "@/middlewares/auth"

/**
 * Agendamentos criados nas últimas 24 horas, do mais novo para o mais antigo.
 * O painel web consulta de tempos em tempos e avisa (som, notificação do
 * navegador e faixa no topo) os que ainda não tinha visto.
 * Profissional (token employee) recebe só os próprios.
 */
export async function listRecentAppointments(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      "/establishments/appointments/recent",
      {
        schema: {
          tags: ["Dashboard"],
          summary: "Agendamentos criados nas últimas 24 horas (avisos)",
          response: {
            200: z.object({
              appointments: z.array(
                z.object({
                  id: z.string(),
                  status: z.string(),
                  date: z.string(),
                  when: z.string(),
                  serviceName: z.string(),
                  professionalId: z.string(),
                  professionalName: z.string(),
                  customerName: z.string(),
                })
              ),
            }),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId, employeeId } =
          await request.getCurrentEstablishmentId()

        const rows = await db
          .select({
            id: appointments.id,
            status: appointments.status,
            date: appointments.date,
            startTime: appointments.startTime,
            serviceName: services.name,
            professionalId: employees.id,
            professionalName: employees.name,
            customerName: customers.name,
          })
          .from(appointments)
          .innerJoin(services, eq(services.id, appointments.serviceId))
          .innerJoin(employees, eq(employees.id, appointments.employeeId))
          .innerJoin(customers, eq(customers.id, appointments.customerId))
          .where(
            and(
              eq(appointments.establishmentId, establishmentId),
              employeeId ? eq(appointments.employeeId, employeeId) : undefined,
              gt(appointments.createdAt, sql`now() - interval '1 day'`)
            )
          )
          .orderBy(desc(appointments.createdAt))
          .limit(50)

        return reply.send({
          appointments: rows.map(({ startTime, ...row }) => ({
            ...row,
            when: format(
              // Hora de Brasília, sem depender do fuso do servidor.
              new Date(
                startTime.toLocaleString("en-US", {
                  timeZone: "America/Sao_Paulo",
                })
              ),
              "EEE dd/MM 'às' HH:mm",
              { locale: ptBR }
            ),
          })),
        })
      }
    )
}
