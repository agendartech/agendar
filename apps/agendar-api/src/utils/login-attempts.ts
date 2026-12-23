import type { FastifyRequest } from "fastify"
import { TooManyRequestsError } from "@/routes/_erros/too-many-requests-error"

const WINDOW_MS = 15 * 60 * 1000
/** Erros seguidos da mesma conexão na mesma conta. */
const MAX_PER_CLIENT = 10
/** Erros na mesma conta somando todas as conexões. */
const MAX_PER_ACCOUNT = 50
const MAX_KEYS = 50_000

const failures = new Map<string, { count: number; expiresAt: number }>()

function countOf(key: string) {
  const entry = failures.get(key)
  if (!entry) return 0
  if (entry.expiresAt <= Date.now()) {
    failures.delete(key)
    return 0
  }
  return entry.count
}

function addFailure(key: string) {
  const count = countOf(key)
  if (count > 0) {
    const entry = failures.get(key)
    if (entry) entry.count = count + 1
    return
  }
  if (failures.size >= MAX_KEYS) {
    for (const [old, { expiresAt }] of failures) {
      if (expiresAt <= Date.now()) failures.delete(old)
    }
    // Ainda cheio: descarta o mais antigo para não crescer sem fim.
    const [oldest] = failures.keys()
    if (failures.size >= MAX_KEYS && oldest) failures.delete(oldest)
  }
  failures.set(key, { count: 1, expiresAt: Date.now() + WINDOW_MS })
}

/**
 * Limite de tentativas de senha (ou código) por conta, em memória: vale por
 * instância da API e zera ao reiniciar. A contagem é por conta, e não só por
 * IP, para continuar valendo se o IP vier errado do proxy.
 *
 * Conta a tentativa antes de conferir a senha, para que pedidos simultâneos
 * não passem do limite; `succeed` desfaz quando a senha está certa.
 */
export function startLoginAttempt(
  request: FastifyRequest,
  scope: "login" | "admin" | "register",
  account: string
) {
  const accountKey = `${scope}:${account}`
  const clientKey = `${accountKey}:${request.ip}`
  if (
    countOf(clientKey) >= MAX_PER_CLIENT ||
    countOf(accountKey) >= MAX_PER_ACCOUNT
  ) {
    throw new TooManyRequestsError(
      "Muitas tentativas. Aguarde 15 minutos e tente de novo."
    )
  }
  addFailure(clientKey)
  addFailure(accountKey)

  return {
    succeed() {
      failures.delete(clientKey)
      const entry = failures.get(accountKey)
      if (entry) entry.count = Math.max(0, entry.count - 1)
    },
  }
}
