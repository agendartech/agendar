import { useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link, Outlet } from "@tanstack/react-router"
import { AxiosError } from "axios"
import React from "react"

import { useAdminAuth } from "@/hooks/use-admin-auth"
import { adminApi } from "@/lib/admin-api-client"
import { clearAdminToken, getAdminToken } from "@/lib/admin-auth"
import { setHomeScreenHead } from "@/lib/home-screen"
import { AdminSettingsMenu } from "./-components/admin-settings-menu"

export const Route = createFileRoute("/admin")({
  component: AdminLayout,
})

function AdminLayout() {
  const queryClient = useQueryClient()
  const { admin, isAuthenticated } = useAdminAuth()
  const isSuperadmin = admin?.role === "superadmin"

  React.useLayoutEffect(() => {
    const interceptorId = adminApi.interceptors.response.use(
      response => response,
      async error => {
        if (error instanceof AxiosError) {
          const status = error.response?.status

          // Sem token é senha errada no login: a tela mostra o erro.
          if (status === 401 && getAdminToken()) {
            queryClient.clear()
            clearAdminToken()
            window.location.href = "/admin/login"
          }
        }
        return Promise.reject(error)
      }
    )

    return () => {
      adminApi.interceptors.response.eject(interceptorId)
    }
  }, [queryClient])

  // O atalho salvo no celular abre o admin, e não o painel da loja.
  React.useEffect(
    () =>
      setHomeScreenHead({
        manifest: "/admin.webmanifest",
        icon: "/admin-icon.png",
        title: "Agendar Admin",
      }),
    []
  )

  // Se não autenticado, renderiza apenas o Outlet (login page tem seu próprio layout)
  if (!isAuthenticated) {
    return <Outlet />
  }

  return (
    <div className="bg-background min-h-screen">
      <header className="border-b">
        <div className="container mx-auto flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
          <h1 className="font-semibold">Admin - Agendar</h1>
          <nav className="order-last flex w-full gap-1 text-sm sm:order-none sm:w-auto">
            {(
              [
                ["/admin", "Visão geral"],
                ["/admin/partners", "Parceiros"],
                ...(isSuperadmin
                  ? ([["/admin/managers", "Gestores"]] as const)
                  : []),
              ] as const
            ).map(([to, label]) => (
              <Link
                key={to}
                to={to}
                activeOptions={{ exact: true }}
                className="rounded-md px-3 py-1.5 text-muted-foreground hover:bg-muted"
                activeProps={{
                  className: "bg-muted font-medium text-foreground",
                }}
              >
                {label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-4">
            <span className="text-muted-foreground text-sm">
              {isSuperadmin ? "Administrador" : "Gestor"}
            </span>
            <AdminSettingsMenu />
          </div>
        </div>
      </header>
      <main className="container mx-auto p-4">
        <Outlet />
      </main>
    </div>
  )
}
