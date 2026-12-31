import { eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import fastifyPlugin from "fastify-plugin"
import { db } from "@/db"
import { admins } from "@/db/schema"
import { ForbiddenError } from "@/routes/_erros/forbidden-request-error"
import { UnauthorizedError } from "@/routes/_erros/unauthorized-error"

export const adminAuth = fastifyPlugin(async (app: FastifyInstance) => {
  app.addHook("preHandler", async request => {
    let payload: { sub: string; role?: string }
    try {
      payload = await request.jwtVerify<{ sub: string; role?: string }>()
    } catch {
      throw new UnauthorizedError("Token inválido ou ausente")
    }
    if (payload.role !== "admin" && payload.role !== "superadmin") {
      throw new UnauthorizedError("Não autorizado")
    }

    // O token vale 7 dias: consultar o banco derruba na hora quem foi
    // desativado ou removido.
    const admin = await db.query.admins.findFirst({
      columns: { id: true, role: true, active: true },
      where: eq(admins.id, payload.sub),
    })
    if (!admin?.active) {
      throw new UnauthorizedError("Não autorizado")
    }

    request.getCurrentAdminId = () => admin.id
    request.getCurrentAdminRole = () => admin.role
  })
})

/** Só o administrador, não os gestores. Registrar depois de `adminAuth`. */
export const requireSuperadmin = fastifyPlugin(async (app: FastifyInstance) => {
  app.addHook("preHandler", async request => {
    if (request.getCurrentAdminRole() !== "superadmin") {
      throw new ForbiddenError("Só o administrador pode fazer isso.")
    }
  })
})
