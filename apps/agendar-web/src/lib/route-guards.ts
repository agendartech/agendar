import { redirect } from "@tanstack/react-router"
import { canAccessAny, type EmployeeArea } from "./employee-permissions"
import type { RouterContext } from "./router-context"

interface BeforeLoadContext {
  context: RouterContext
  location: {
    href: string
  }
}

export async function requireAuth({ context, location }: BeforeLoadContext) {
  if (context.auth.isLoading) {
    return
  }

  if (!context.auth.isAuthenticated) {
    throw redirect({
      to: "/login",
      search: {
        redirect: location.href,
      },
    })
  }
}

export async function requirePartner({ context }: BeforeLoadContext) {
  if (context.auth.isLoading) {
    return
  }

  if (context.auth.role === "employee") {
    throw redirect({
      to: "/app",
    })
  }
}

/**
 * Rota liberável ao profissional por área (cadastro dele); basta uma das
 * áreas.
 */
export function requireArea(...areas: EmployeeArea[]) {
  return async ({ context }: BeforeLoadContext) => {
    if (context.auth.isLoading) return
    if (!canAccessAny(context.auth, areas)) {
      throw redirect({ to: "/app" })
    }
  }
}
