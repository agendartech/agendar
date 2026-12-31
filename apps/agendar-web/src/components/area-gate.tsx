import { Navigate } from "@tanstack/react-router"
import type { ReactNode } from "react"
import { useAuth } from "@/hooks/use-auth"
import { canAccessAny, type EmployeeArea } from "@/lib/employee-permissions"

/**
 * Confere a permissão depois que o login carrega: o beforeLoad das rotas
 * pula a checagem quando a página é aberta direto pela URL.
 */
export function AreaGate({
  areas,
  children,
}: {
  areas: EmployeeArea[]
  children: ReactNode
}) {
  const auth = useAuth()
  if (auth.isLoading) return null
  if (!canAccessAny(auth, areas)) return <Navigate to="/app" />
  return children
}
