import crypto from "node:crypto"
import { and, eq, inArray } from "drizzle-orm"
import type { FastifyBaseLogger } from "fastify"
import { db } from "@/db"
import { appSettings, webPushSubscriptions } from "@/db/schema"
import { env } from "@/env"

/**
 * Web Push (RFC 8030) com VAPID (RFC 8292) e criptografia aes128gcm
 * (RFC 8291), feito com node:crypto para não depender de biblioteca.
 * As chaves VAPID vêm de VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY ou são geradas
 * na primeira vez e guardadas em app_settings.
 */

/** Serviços de push dos navegadores (Chrome, Firefox, Safari e Edge). */
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
]

/**
 * A inscrição vem do navegador e a do cliente não tem login: sem conferir o
 * endereço, a API faria requisições para onde qualquer um mandasse.
 */
export function isPushServiceUrl(endpoint: string) {
  try {
    const { protocol, hostname, port } = new URL(endpoint)
    return (
      protocol === "https:" &&
      port === "" &&
      PUSH_HOSTS.some(
        host => hostname === host || hostname.endsWith(`.${host}`)
      )
    )
  } catch {
    return false
  }
}

const b64url = (buf: Buffer) => buf.toString("base64url")
const fromB64url = (value: string) => Buffer.from(value, "base64url")

interface VapidKeys {
  publicKey: string
  privateKey: string
}

let cachedKeys: Promise<VapidKeys> | null = null

export function getVapidKeys() {
  cachedKeys ??= loadVapidKeys().catch(err => {
    cachedKeys = null
    throw err
  })
  return cachedKeys
}

async function loadVapidKeys(): Promise<VapidKeys> {
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    return {
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
    }
  }
  const stored = await db.query.appSettings.findFirst({
    where: eq(appSettings.key, "vapid_keys"),
  })
  if (stored) return JSON.parse(stored.value) as VapidKeys

  const ecdh = crypto.createECDH("prime256v1")
  ecdh.generateKeys()
  const keys = {
    publicKey: b64url(ecdh.getPublicKey()),
    privateKey: b64url(ecdh.getPrivateKey()),
  }
  await db
    .insert(appSettings)
    .values({ key: "vapid_keys", value: JSON.stringify(keys) })
    .onConflictDoNothing()
  // Se outra instância gravou antes, vale a que está no banco.
  const saved = await db.query.appSettings.findFirst({
    where: eq(appSettings.key, "vapid_keys"),
  })
  return saved ? (JSON.parse(saved.value) as VapidKeys) : keys
}

function vapidPrivateKey(keys: VapidKeys) {
  const pub = fromB64url(keys.publicKey)
  return crypto.createPrivateKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      d: keys.privateKey,
      x: b64url(pub.subarray(1, 33)),
      y: b64url(pub.subarray(33, 65)),
    },
  })
}

function vapidAuthorization(endpoint: string, keys: VapidKeys) {
  const header = b64url(
    Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" }))
  )
  const payload = b64url(
    Buffer.from(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
        sub: env.VAPID_SUBJECT ?? "mailto:contato@agendar.tec.br",
      })
    )
  )
  const signature = crypto.sign("sha256", Buffer.from(`${header}.${payload}`), {
    key: vapidPrivateKey(keys),
    dsaEncoding: "ieee-p1363",
  })
  return `vapid t=${header}.${payload}.${b64url(signature)}, k=${keys.publicKey}`
}

const hmac = (key: Buffer, data: Buffer) =>
  crypto.createHmac("sha256", key).update(data).digest()

/** Cifra o conteúdo para a inscrição (RFC 8291, um registro só). */
export function encryptPayload(
  payload: Buffer,
  subscription: { p256dh: string; auth: string },
  // Só para teste: permite fixar sal e chave efêmera.
  fixed?: { salt: Buffer; ecdh: crypto.ECDH }
) {
  const uaPublic = fromB64url(subscription.p256dh)
  const authSecret = fromB64url(subscription.auth)
  const ecdh =
    fixed?.ecdh ??
    (() => {
      const e = crypto.createECDH("prime256v1")
      e.generateKeys()
      return e
    })()
  const asPublic = ecdh.getPublicKey()
  const shared = ecdh.computeSecret(uaPublic)
  const salt = fixed?.salt ?? crypto.randomBytes(16)

  const prkKey = hmac(authSecret, shared)
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0"),
    uaPublic,
    asPublic,
  ])
  const ikm = hmac(prkKey, Buffer.concat([keyInfo, Buffer.from([1])]))
  const prk = hmac(salt, ikm)
  const cek = hmac(
    prk,
    Buffer.from("Content-Encoding: aes128gcm\0\x01", "binary")
  ).subarray(0, 16)
  const nonce = hmac(
    prk,
    Buffer.from("Content-Encoding: nonce\0\x01", "binary")
  ).subarray(0, 12)

  const cipher = crypto.createCipheriv("aes-128-gcm", cek, nonce)
  const encrypted = Buffer.concat([
    cipher.update(Buffer.concat([payload, Buffer.from([2])])),
    cipher.final(),
    cipher.getAuthTag(),
  ])

  const recordSize = Buffer.alloc(4)
  recordSize.writeUInt32BE(4096)
  return Buffer.concat([
    salt,
    recordSize,
    Buffer.from([asPublic.length]),
    asPublic,
    encrypted,
  ])
}

export interface PushMessage {
  title: string
  body: string
  /** Página aberta ao tocar na notificação. */
  url?: string
  tag?: string
}

type Subscription = typeof webPushSubscriptions.$inferSelect

/** Envia uma notificação; devolve o status HTTP do serviço de push. */
async function sendOne(subscription: Subscription, message: PushMessage) {
  // Inscrição antiga, gravada antes da conferência: apagada como vencida.
  if (!isPushServiceUrl(subscription.endpoint)) return 410
  const keys = await getVapidKeys()
  const body = encryptPayload(
    Buffer.from(JSON.stringify(message)),
    subscription
  )
  const response = await fetch(subscription.endpoint, {
    method: "POST",
    redirect: "error",
    headers: {
      Authorization: vapidAuthorization(subscription.endpoint, keys),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(24 * 60 * 60),
      Urgency: "high",
    },
    body,
  })
  return response.status
}

/**
 * Manda para todas as inscrições dos donos indicados. Inscrição vencida
 * (404/410) é apagada. Nunca lança: só registra no log.
 */
export async function sendWebPush(
  owners: { type: Subscription["ownerType"]; id: string }[],
  message: PushMessage | ((owner: Subscription) => PushMessage),
  log: FastifyBaseLogger
) {
  try {
    const types = [...new Set(owners.map(owner => owner.type))]
    const subscriptions = (
      await Promise.all(
        types.map(type =>
          db.query.webPushSubscriptions.findMany({
            where: and(
              eq(webPushSubscriptions.ownerType, type),
              inArray(
                webPushSubscriptions.ownerId,
                owners.filter(owner => owner.type === type).map(o => o.id)
              )
            ),
          })
        )
      )
    ).flat()

    await Promise.all(
      subscriptions.map(async subscription => {
        try {
          const status = await sendOne(
            subscription,
            typeof message === "function" ? message(subscription) : message
          )
          if (status === 404 || status === 410) {
            await db
              .delete(webPushSubscriptions)
              .where(eq(webPushSubscriptions.id, subscription.id))
          } else if (status >= 400) {
            log.warn({ status }, "Web Push recusado")
          }
        } catch (err) {
          log.error(err, "Erro ao enviar Web Push")
        }
      })
    )
  } catch (err) {
    log.error(err, "Erro ao enviar Web Push")
  }
}
