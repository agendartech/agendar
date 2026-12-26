import { PassThrough } from "node:stream"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import {
  onScheduleChange,
  scheduleListenersCount,
} from "@/utils/schedule-events"

/** Proxies derrubam conexão parada; um comentário a mantém aberta. */
const HEARTBEAT_MS = 25_000
/** Acima disso a tela fica só com a busca periódica. */
const MAX_STREAMS = 2_000

export async function streamAvailability(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/availability/stream",
    {
      schema: {
        tags: ["Availability"],
        summary: "Notify when available time slots change (SSE)",
        querystring: z.object({
          employeeId: z.string().uuid(),
          establishmentId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      if (scheduleListenersCount() >= MAX_STREAMS) {
        return reply.status(503).send({ message: "Muitas telas conectadas" })
      }

      // Rota pública: o aviso diz só que mudou, sem dado nenhum.
      const { employeeId, establishmentId } = request.query
      const stream = new PassThrough()
      stream.write("retry: 3000\n\n")

      const unsubscribe = onScheduleChange(
        [employeeId.toLowerCase(), establishmentId.toLowerCase()],
        () => stream.write("data: changed\n\n")
      )
      const heartbeat = setInterval(() => stream.write(":\n\n"), HEARTBEAT_MS)

      stream.once("close", () => {
        clearInterval(heartbeat)
        unsubscribe()
      })
      reply.raw.once("close", () => stream.destroy())

      return reply
        .header("Content-Type", "text/event-stream")
        .header("Cache-Control", "no-cache, no-transform")
        .header("X-Accel-Buffering", "no")
        .send(stream)
    }
  )
}
