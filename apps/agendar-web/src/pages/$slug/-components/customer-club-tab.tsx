import { useQuery } from "@tanstack/react-query"
import { format, parseISO } from "date-fns"
import { Crown } from "lucide-react"
import { Card } from "@/components/ui/card"
import { getMyClubMembership } from "@/http/public/club"

/** Aba "Assinatura" em Meus agendamentos: a assinatura do cliente no salão. */
export function CustomerClubTab({
  slug,
  phone,
}: {
  slug: string
  phone: string
}) {
  const { data: membership, isLoading } = useQuery({
    queryKey: ["public", "club", "me", slug, phone],
    queryFn: () => getMyClubMembership(slug, phone),
    enabled: !!phone,
  })

  if (isLoading) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Carregando...
      </p>
    )
  }

  if (!membership) {
    return (
      <div className="py-8 text-center text-muted-foreground">
        <Crown className="mx-auto mb-2 size-10 opacity-50" />
        <p>Você não tem assinatura neste salão.</p>
        <p className="text-sm">
          Quando o salão oferece, os planos aparecem na aba Assinatura do link.
        </p>
      </div>
    )
  }

  const today = format(new Date(), "yyyy-MM-dd")
  const paidUntil = membership.paidUntil
  const pending = membership.status === "pending" || !paidUntil
  const active = !pending && paidUntil >= today

  return (
    <Card className="p-4">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <Crown className="size-5 text-primary" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <p className="font-semibold">{membership.planName}</p>
            <span
              className={
                pending
                  ? "rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-700"
                  : active
                    ? "rounded-full bg-green-100 px-2 py-1 text-xs font-medium text-green-700"
                    : "rounded-full bg-red-100 px-2 py-1 text-xs font-medium text-red-700"
              }
            >
              {pending ? "Aguardando" : active ? "Ativa" : "Vencida"}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            {pending
              ? "Aguardando o primeiro pagamento no salão para ativar."
              : active
                ? `Ativa até ${format(parseISO(paidUntil), "dd/MM/yyyy")}.`
                : `Venceu em ${format(parseISO(paidUntil), "dd/MM/yyyy")}. Renove no salão.`}
          </p>
        </div>
      </div>
    </Card>
  )
}
