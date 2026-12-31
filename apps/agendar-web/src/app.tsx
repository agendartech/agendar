import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createRouter, RouterProvider } from "@tanstack/react-router"
import { NuqsAdapter } from "nuqs/adapters/react"
import React from "react"
import { I18nProvider } from "react-aria-components"

import { toast } from "sonner"

import { keepDialogsAboveKeyboard } from "@/lib/dialogs-above-keyboard"
import { getErrorMessage } from "@/lib/error-message"
import { restoreAtDashboard, returnToDashboard } from "@/lib/open-at-dashboard"
import { openPagesAtTop } from "@/lib/open-pages-at-top"
import { routeTree } from "@/router-tree.gen"
import { RouteError } from "./components/route-error"
import { ThemeProvider } from "./components/theme-provider"
import { Toaster } from "./components/ui/sonner"
import { useAdminAuth } from "./hooks/use-admin-auth"
import { useAuth } from "./hooks/use-auth"

restoreAtDashboard()
keepDialogsAboveKeyboard()

const router = createRouter({
  routeTree,
  defaultErrorComponent: RouteError,
  context: {
    auth: {
      isAuthenticated: false,
      partner: null,
      employee: null,
      employeeEstablishment: null,
      role: null,
      isLoading: false,
    },
    adminAuth: {
      isAuthenticated: false,
      admin: null,
      isLoading: false,
    },
  },
})

openPagesAtTop(router)
returnToDashboard(router)

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router
  }
}

function InnerApp() {
  const auth = useAuth()
  const adminAuth = useAdminAuth()

  return <RouterProvider router={router} context={{ auth, adminAuth }} />
}

export function App() {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 1000 * 60 * 5, // 5 minutes
          },
          mutations: {
            onError(error) {
              toast.error(getErrorMessage(error))
            },
          },
        },
      })
  )

  return (
    <I18nProvider locale="pt-BR">
      <NuqsAdapter>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider defaultTheme="light" storageKey="vite-ui-theme">
            <InnerApp />
            <Toaster richColors />
          </ThemeProvider>
        </QueryClientProvider>
      </NuqsAdapter>
    </I18nProvider>
  )
}
