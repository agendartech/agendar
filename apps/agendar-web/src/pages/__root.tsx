import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
} from "@tanstack/react-router"
import React from "react"
import type { RouterContext } from "@/lib/router-context"

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootComponent,
  head: () => ({
    meta: [
      {
        name: "description",
        content: "Faça o gerenciamento de seus atendimentos com o Agendar",
      },
      {
        title: "Agendar",
      },
    ],
    links: [
      {
        rel: "icon",
        href: "/favicon.ico",
      },
    ],
  }),
})

function RootComponent() {
  // O navegador usa o primeiro <title>: sem retirar o do index.html, o título
  // de cada página (o nome da loja, por exemplo) nunca apareceria.
  React.useLayoutEffect(() => {
    for (const element of document.head.querySelectorAll("[data-static]")) {
      element.remove()
    }
  }, [])

  return (
    <>
      <HeadContent />
      <Outlet />
    </>
  )
}
