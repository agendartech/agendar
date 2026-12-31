import type { ErrorComponentProps } from "@tanstack/react-router"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { isStaleChunkError, reloadForNewVersion } from "@/lib/stale-chunk"

export function RouteError({ error, reset }: ErrorComponentProps) {
  const staleChunk = isStaleChunkError(error)
  const [reloading, setReloading] = useState(staleChunk)

  useEffect(() => {
    if (staleChunk && !reloadForNewVersion()) setReloading(false)
  }, [staleChunk])

  if (reloading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6 text-sm text-muted-foreground">
        Atualizando para a versão nova...
      </div>
    )
  }

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-lg font-semibold">Algo deu errado nesta tela.</p>
      <p className="max-w-sm text-sm text-muted-foreground">
        {error instanceof Error ? error.message : String(error)}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" onClick={reset}>
          Tentar de novo
        </Button>
        <Button onClick={() => window.location.reload()}>
          Recarregar página
        </Button>
      </div>
    </div>
  )
}
