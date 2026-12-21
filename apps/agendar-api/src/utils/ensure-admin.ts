import bcrypt from "bcrypt"
import { eq } from "drizzle-orm"
import { db } from "@/db"
import { admins } from "@/db/schema"
import { env } from "@/env"

/**
 * Cria o administrador do Agendar a partir de ADMIN_EMAIL e ADMIN_PASSWORD
 * (variáveis do serviço da API). Se ele já existe, atualiza a senha: trocar a
 * variável e reiniciar a API é o jeito de redefinir a senha do admin.
 */
export async function ensureAdminFromEnv() {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase()
  const password = env.ADMIN_PASSWORD
  if (!email || !password) return

  const existing = await db.query.admins.findFirst({
    where: eq(admins.email, email),
  })
  if (existing && (await bcrypt.compare(password, existing.password))) return

  const hashed = await bcrypt.hash(password, 10)
  if (existing) {
    await db
      .update(admins)
      .set({ password: hashed, role: "superadmin" })
      .where(eq(admins.id, existing.id))
  } else {
    await db
      .insert(admins)
      .values({ email, password: hashed, role: "superadmin" })
  }
  console.log(`[admin] administrador ${email} pronto para /admin/login`)
}
