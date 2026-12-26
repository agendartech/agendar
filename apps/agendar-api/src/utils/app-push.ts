import { inArray } from "drizzle-orm"
import type { FastifyBaseLogger } from "fastify"
import { messaging } from "@/clients/firebase"
import { db } from "@/db"
import { fcmTokens } from "@/db/schema"

/**
 * Notificação no app do celular (FCM) para os usuários indicados. O texto
 * pode mudar conforme quem recebe. Erro de envio só vai para o log.
 */
export async function sendAppPush(
  userIds: string[],
  message: (userId: string) => { title: string; body: string },
  data: Record<string, string>,
  log: FastifyBaseLogger
) {
  const tokens = await db.query.fcmTokens.findMany({
    where: inArray(fcmTokens.userId, userIds),
  })
  const sent = new Set<string>()
  await Promise.all(
    tokens.map(async ({ token, userId }) => {
      if (sent.has(token)) return
      sent.add(token)
      try {
        await messaging.send({ token, notification: message(userId), data })
      } catch (err) {
        log.error(err, "Erro ao enviar notificação FCM")
      }
    })
  )
}
