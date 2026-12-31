import { redirect } from "@tanstack/react-router"
import type { RouterContext } from "./router-context"

interface BeforeLoadContext {
  context: RouterContext
}

export async function requireAdminAuth({ context }: BeforeLoadContext) {
  if (context.adminAuth.isLoading) {
    return
  }

  if (!context.adminAuth.isAuthenticated) {
    throw redirect({
      to: "/admin/login",
    })
  }
}

/** Telas só do administrador. A API também recusa o gestor. */
export async function requireSuperadmin({ context }: BeforeLoadContext) {
  await requireAdminAuth({ context })

  if (context.adminAuth.admin?.role !== "superadmin") {
    throw redirect({ to: "/admin" })
  }
}
