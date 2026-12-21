import { useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link, Outlet } from "@tanstack/react-router"
import { AxiosError } from "axios"
import React from "react"

import { useAdminAuth } from "@/hooks/use-admin-auth"
import { adminApi } from "@/lib/admin-api-client"
import { clearAdminToken } from "@/lib/admin-auth"

export const Route = createFileRoute("/admin")({
  component: AdminLayout,
})

function AdminLayout() {
  const queryClient = useQueryClient()
  const { admin, isAuthenticated } = useAdminAuth()

  React.useLayoutEffect(() => {
    const interceptorId = adminApi.interceptors.response.use(
      response => response,
      async error => {
        if (error instanceof AxiosError) {
          const status = error.response?.status

          if (status === 401) {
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

  // Se não autenticado, renderiza apenas o Outlet (login page tem seu próprio layout)
  if (!isAuthenticated) {
    return <Outlet />
  }

  return (
    <div className="bg-background min-h-screen">
      <header className="border-b">
        <div className="container mx-auto flex min-h-14 flex-wrap items-center justify-between gap-2 px-4 py-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <h1 className="font-semibold">Admin - Agendar</h1>
            <nav className="flex gap-1 text-sm">
              {(
                [
                  ["/admin", "Visão geral"],
                  ["/admin/partners", "Parceiros"],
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
          </div>
          <div className="flex items-center gap-4">
            <span className="text-muted-foreground text-sm">{admin?.role}</span>
            <button
              type="button"
              onClick={() => {
                clearAdminToken()
                window.location.href = "/admin/login"
              }}
              className="text-sm text-red-500 hover:underline"
            >
              Sair
            </button>
          </div>
        </div>
      </header>
      <main className="container mx-auto p-4">
        <Outlet />
      </main>
    </div>
  )
}
