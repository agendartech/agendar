import { useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router"
import { AxiosError } from "axios"
import React from "react"
import { AppointmentAlerts } from "@/components/appointment-alerts"

import { useAuth } from "@/hooks/use-auth"
import { useEstablishment } from "@/hooks/use-establishment"
import { useSubscription } from "@/hooks/use-subscription"
import { api } from "@/lib/api-client"
import { clearToken } from "@/lib/auth"
import { usePanelHomeScreen } from "@/lib/home-screen"
import { requireAuth } from "@/lib/route-guards"
import { AppHeader } from "./-components/app-header"
import { PlanExpiredWarning } from "./-components/plan-expired-warning"

export const Route = createFileRoute("/app")({
  beforeLoad: requireAuth,
  component: RouteComponent,
})

function RouteComponent() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { isLoading: authIsLoading, role } = useAuth()
  const { hasActiveSubscription, isLoading: subscriptionIsLoading } =
    useSubscription()
  const { establishment, isLoading: establishmentIsLoading } =
    useEstablishment()
  usePanelHomeScreen(
    establishment ??
      (authIsLoading || establishmentIsLoading ? undefined : null)
  )

  React.useLayoutEffect(() => {
    const interceptorId = api.interceptors.response.use(
      response => response,
      async error => {
        if (error instanceof AxiosError) {
          const status = error.response?.status

          if (status === 401) {
            queryClient.clear()
            clearToken()
            navigate({
              to: "/login",
              replace: true,
              search: { redirect: undefined },
            })
          }
        }
        return Promise.reject(error)
      }
    )

    return () => {
      api.interceptors.response.eject(interceptorId)
    }
  }, [navigate, queryClient])

  const isEmployee = role === "employee"
  const isLoading = authIsLoading || (!isEmployee && subscriptionIsLoading)

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    )
  }

  if (!isEmployee && !hasActiveSubscription) {
    return <PlanExpiredWarning />
  }

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <AppHeader />
      <main className="flex flex-1 flex-col">
        <Outlet />
      </main>
      <AppointmentAlerts />
    </div>
  )
}
