import { useMutation } from "@tanstack/react-query"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { Loader2 } from "lucide-react"
import React from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { finishMercadoPago } from "@/http/online-payments/online-payments"
import { getErrorMessage } from "@/lib/error-message"
import { requirePartner } from "@/lib/route-guards"

export const Route = createFileRoute("/app/mercado-pago/")({
  beforeLoad: requirePartner,
  component: MercadoPagoReturn,
})

/** Volta do Mercado Pago depois que o dono autoriza a conta da loja. */
function MercadoPagoReturn() {
  const navigate = useNavigate()
  const [params] = React.useState(() => {
    const search = new URL(window.location.href).searchParams
    return { code: search.get("code"), state: search.get("state") }
  })
  const started = React.useRef(false)
  const { mutate, error } = useMutation({
    mutationFn: finishMercadoPago,
    onSuccess: () => {
      toast.success("Mercado Pago conectado!")
      navigate({
        to: "/app/store",
        search: { tab: "pagamentos", guia: "inicio" } as never,
        replace: true,
      })
    },
    // O erro aparece na própria página.
    onError: () => {},
  })

  React.useEffect(() => {
    // O código só vale uma vez.
    if (started.current || !params.code || !params.state) return
    started.current = true
    mutate({ code: params.code, state: params.state })
  }, [mutate, params])

  const problem = error
    ? getErrorMessage(error)
    : !params.code || !params.state
      ? "A conta não foi autorizada no Mercado Pago."
      : null

  return (
    <div className="flex flex-col items-center gap-4 p-10 text-center">
      {problem ? (
        <>
          <p>{problem}</p>
          <Button asChild>
            <Link to="/app/store" search={{ tab: "pagamentos" } as never}>
              Voltar para Pagamentos
            </Link>
          </Button>
        </>
      ) : (
        <>
          <Loader2 className="size-8 animate-spin" />
          <p>Conectando o Mercado Pago...</p>
        </>
      )}
    </div>
  )
}
