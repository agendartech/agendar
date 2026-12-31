import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import {
  getWhatsAppPreferences,
  updateWhatsAppPreferences,
  type WhatsAppOptOut,
} from "@/http/customer-messages/customer-messages"
import { getErrorMessage } from "@/lib/error-message"

/** Aberta pelo "Não quer mais receber?" das mensagens de WhatsApp. */
export const Route = createFileRoute("/$slug/avisos/")({
  validateSearch: z.object({
    c: z.string().catch(""),
    k: z.string().catch(""),
  }),
  component: WhatsAppPreferences,
})

const OPTIONS: { value: WhatsAppOptOut; title: string; description: string }[] =
  [
    {
      value: null,
      title: "Receber tudo",
      description: "Confirmação, lembrete, cancelamento e aniversário.",
    },
    {
      value: "birthday",
      title: "Só sobre meus horários",
      description: "Sem a mensagem de aniversário.",
    },
    {
      value: "all",
      title: "Não receber nada",
      description: "Você também fica sem a confirmação e o lembrete.",
    },
  ]

function WhatsAppPreferences() {
  const { slug } = Route.useParams()
  const { c, k } = Route.useSearch()
  const queryClient = useQueryClient()
  const queryKey = ["whatsapp-preferences", slug, c]
  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () => getWhatsAppPreferences({ slug, c, k }),
    retry: false,
  })
  const save = useMutation({
    mutationFn: updateWhatsAppPreferences,
    onSuccess: (_, { optOut }) => {
      queryClient.setQueryData(queryKey, data && { ...data, optOut })
      toast.success("Escolha salva")
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="size-8 animate-spin" />
      </div>
    )
  }

  return (
    <main className="mx-auto max-w-md space-y-4 p-6">
      <h1 className="text-2xl font-bold">Mensagens no WhatsApp</h1>
      {data ? (
        <>
          <p className="text-muted-foreground">
            Escolha o que você quer receber de <b>{data.shopName}</b>.
          </p>
          <div className="space-y-2">
            {OPTIONS.map(({ value, title, description }) => {
              const selected = data.optOut === value
              return (
                <Button
                  key={title}
                  variant={selected ? "default" : "outline"}
                  className="h-auto w-full flex-col items-start gap-0.5 whitespace-normal py-3 text-left"
                  aria-pressed={selected}
                  disabled={save.isPending}
                  onClick={() => save.mutate({ slug, c, k, optOut: value })}
                >
                  <span className="font-medium">{title}</span>
                  <span className="text-sm font-normal opacity-80">
                    {description}
                  </span>
                </Button>
              )
            })}
          </div>
        </>
      ) : (
        <p className="text-muted-foreground">
          Este link não é válido. Abra de novo pelo link da mensagem que você
          recebeu.
        </p>
      )}
    </main>
  )
}
