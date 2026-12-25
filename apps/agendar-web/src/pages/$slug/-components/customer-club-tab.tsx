import { differenceInCalendarDays, format, parseISO } from "date-fns"
import { CalendarClock, Crown, Scissors } from "lucide-react"
import { Card } from "@/components/ui/card"
import { formatPriceFromCents } from "@/lib/utils"
import { CancelPlanButton } from "./cancel-plan-button"
import { useMyClubMembership } from "./club-included"
import { OnlinePurchases } from "./online-purchases"

/** Aba "Assinatura" em Meus agendamentos: a assinatura do cliente no salão. */
export function CustomerClubTab({
  slug,
  phone,
}: {
  slug: string
  phone: string
}) {
  const { data: membership, isLoading } = useMyClubMembership(slug, phone)

  if (isLoading) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Carregando...
      </p>
    )
  }

  if (!membership) {
    return (
      <div className="space-y-4">
        <OnlinePurchases slug={slug} kind="club" />
        <div className="py-8 text-center text-muted-foreground">
          <Crown className="mx-auto mb-2 size-10 opacity-50" />
          <p>Você não tem assinatura neste estabelecimento.</p>
          <p className="text-sm">
            Quando o estabelecimento oferece, os planos aparecem na aba
            Assinatura do link.
          </p>
        </div>
      </div>
    )
  }

  const today = format(new Date(), "yyyy-MM-dd")
  const paidUntil = membership.paidUntil
  const pending = membership.status === "pending" || !paidUntil
  const active = !pending && paidUntil >= today
  const daysLeft = active
    ? differenceInCalendarDays(parseISO(paidUntil), parseISO(today))
    : 0
  const daysLeftText =
    daysLeft === 0
      ? "Vence hoje"
      : daysLeft === 1
        ? "Falta 1 dia"
        : `Faltam ${daysLeft} dias`

  const used = membership.usedThisMonth ?? 0
  const limit = membership.monthlyLimit
  const remaining = limit === null ? null : Math.max(limit - used, 0)

  return (
    <div className="space-y-3">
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
                ? `Agende normalmente: a 1ª mensalidade (${formatPriceFromCents(membership.price)}) é paga no estabelecimento no primeiro atendimento.`
                : active
                  ? `Ativa até ${format(parseISO(paidUntil), "dd/MM/yyyy")}.`
                  : membership.autoRenew
                    ? "Renovando no cartão."
                    : `Venceu em ${format(parseISO(paidUntil), "dd/MM/yyyy")}. Renove no estabelecimento.`}
            </p>
            {membership.status === "pending" && (
              <CancelPlanButton
                slug={slug}
                phone={phone}
                name={membership.planName}
              />
            )}
          </div>
        </div>

        {active && (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-muted/60 p-3">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CalendarClock className="size-3.5" />
                Validade
              </div>
              <p className="mt-1 text-lg font-semibold leading-tight">
                {daysLeftText}
              </p>
            </div>
            <div className="rounded-lg bg-muted/60 p-3">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Scissors className="size-3.5" />
                Atendimentos no mês
              </div>
              {remaining === null ? (
                <p className="mt-1 text-lg font-semibold leading-tight">
                  Ilimitados
                </p>
              ) : (
                <>
                  <p className="mt-1 text-lg font-semibold leading-tight">
                    {remaining === 1 ? "Resta 1" : `Restam ${remaining}`}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Usou {used} de {limit}
                  </p>
                </>
              )}
            </div>
          </div>
        )}
      </Card>
      <OnlinePurchases slug={slug} kind="club" />
    </div>
  )
}
