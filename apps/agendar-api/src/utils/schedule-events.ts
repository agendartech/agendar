import type { FastifyBaseLogger } from "fastify"
import postgres from "postgres"
import { pg } from "@/db"
import { env } from "@/env"

/**
 * Avisos de "os horários livres mudaram", do banco para as telas abertas.
 *
 * Gatilhos no Postgres (migration 0032) mandam o id do profissional ou do
 * estabelecimento no canal abaixo, no commit. Cada instância da API escuta o
 * canal, então funciona com mais de uma no ar.
 */
const CHANNEL = "schedule_changed"
const PING = "ping"
const WATCHDOG_MS = 30_000

type Listener = { ids: string[]; onChange: () => void }

const listeners = new Set<Listener>()

/** Chama `onChange` quando muda a agenda de algum dos ids. */
export function onScheduleChange(ids: string[], onChange: () => void) {
  const listener = { ids, onChange }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function scheduleListenersCount() {
  return listeners.size
}

export function startScheduleEvents(log: FastifyBaseLogger) {
  let client: postgres.Sql | null = null
  let lastSeen = 0

  function connect() {
    client?.end({ timeout: 1 }).catch(() => {})
    client = postgres(env.DATABASE_URL, { max: 1 })
    client
      .listen(
        CHANNEL,
        id => {
          lastSeen = Date.now()
          if (id === PING) return
          for (const { ids, onChange } of listeners) {
            if (ids.includes(id)) onChange()
          }
        },
        // Também roda ao reconectar: o que mudou no intervalo se perdeu.
        () => {
          lastSeen = Date.now()
          for (const { onChange } of listeners) onChange()
        }
      )
      .catch(err => log.error(err, "Falha ao escutar mudanças na agenda"))
  }

  connect()

  // O driver tenta religar só uma vez. Com telas abertas, um aviso de teste
  // confere se a escuta está viva; sem resposta, abre outra conexão.
  setInterval(async () => {
    if (listeners.size === 0) return
    const sentAt = Date.now()
    try {
      await pg.notify(CHANNEL, PING)
    } catch {
      return // Banco fora do ar: tenta na próxima volta.
    }
    setTimeout(() => {
      if (lastSeen >= sentAt) return
      log.warn("Escuta da agenda caiu, reconectando")
      connect()
    }, 5_000).unref()
  }, WATCHDOG_MS).unref()
}
