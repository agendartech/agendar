import crypto from "node:crypto"
import { env } from "@/env"

const key = (purpose: string) =>
  Buffer.from(
    crypto.hkdfSync("sha256", env.JWT_SECRET, "", `agendar:${purpose}`, 32)
  )

/** Cifra um segredo para guardar no banco (AES-256-GCM). */
export function sealSecret(value: string) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv("aes-256-gcm", key("secret-box"), iv)
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url")
}

/** Abre o que `sealSecret` cifrou. Lança se o JWT_SECRET mudou. */
export function openSecret(sealed: string) {
  const raw = Buffer.from(sealed, "base64url")
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key("secret-box"),
    raw.subarray(0, 12)
  )
  decipher.setAuthTag(raw.subarray(12, 28))
  return Buffer.concat([
    decipher.update(raw.subarray(28)),
    decipher.final(),
  ]).toString("utf8")
}

/** Assinatura curta de um valor, para links e estados que voltam de fora. */
export function signValue(purpose: string, value: string) {
  return crypto
    .createHmac("sha256", key(purpose))
    .update(value)
    .digest("base64url")
}

export function isSignedValue(
  purpose: string,
  value: string,
  signature: string
) {
  const expected = Buffer.from(signValue(purpose, value))
  const received = Buffer.from(signature)
  return (
    expected.length === received.length &&
    crypto.timingSafeEqual(expected, received)
  )
}
