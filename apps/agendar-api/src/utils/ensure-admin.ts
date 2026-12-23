import bcrypt from "bcrypt"
import { and, eq, ne } from "drizzle-orm"
import { db } from "@/db"
import { admins, appSettings } from "@/db/schema"
import { env } from "@/env"

const SETTING_KEY = "admin_env_credentials"

/** Último ADMIN_EMAIL/ADMIN_PASSWORD aplicado (senha em hash). */
interface AppliedCredentials {
  email: string
  password: string
}

function demoteOthers(executor: Pick<typeof db, "update">, email: string) {
  return executor
    .update(admins)
    .set({ role: "admin" })
    .where(and(eq(admins.role, "superadmin"), ne(admins.email, email)))
}

/**
 * Cria o administrador do Agendar a partir de ADMIN_EMAIL e ADMIN_PASSWORD
 * (variáveis do serviço da API). Se ele já existe, a senha só é atualizada
 * quando a variável muda: assim, reiniciar a API não desfaz uma senha
 * redefinida pelo "Esqueceu a senha?".
 *
 * O administrador é único: só ele cadastra gestores. Se ADMIN_EMAIL mudar, o
 * anterior vira gestor e pode ser desativado ou removido pelo novo.
 */
export async function ensureAdminFromEnv() {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase()
  const password = env.ADMIN_PASSWORD
  if (!email || !password) return

  const existing = await db.query.admins.findFirst({
    where: eq(admins.email, email),
  })
  const stored = await db.query.appSettings.findFirst({
    where: eq(appSettings.key, SETTING_KEY),
  })
  const applied = stored
    ? (JSON.parse(stored.value) as AppliedCredentials)
    : null

  if (
    existing?.role === "superadmin" &&
    existing.active &&
    applied?.email === email &&
    (await bcrypt.compare(password, applied.password))
  ) {
    await demoteOthers(db, email)
    return
  }

  const hashed = await bcrypt.hash(password, 10)
  const value = JSON.stringify({ email, password: hashed })

  await db.transaction(async tx => {
    await tx
      .insert(admins)
      .values({ email, password: hashed, role: "superadmin" })
      .onConflictDoUpdate({
        target: admins.email,
        set: { password: hashed, role: "superadmin", active: true },
      })
    await demoteOthers(tx, email)
    await tx
      .insert(appSettings)
      .values({ key: SETTING_KEY, value })
      .onConflictDoUpdate({ target: appSettings.key, set: { value } })
  })
  console.log(`[admin] administrador ${email} pronto para /admin/login`)
}
