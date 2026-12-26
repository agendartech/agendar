import { useQuery } from "@tanstack/react-query"
import { useParams } from "@tanstack/react-router"
import { differenceInCalendarDays, format, parseISO } from "date-fns"
import { Crown } from "lucide-react"
import React from "react"
import { Button } from "@/components/ui/button"
import { getMyClubMembership, type PublicClubPlan } from "@/http/public/club"
import type { PaymentOptions } from "@/http/public/online-payments"
import { useSavedCustomer } from "@/lib/customer-session"
import { formatPriceFromCents } from "@/lib/utils"
import { CancelPlanButton } from "./cancel-plan-button"
import { OnlinePurchases } from "./online-purchases"
import { PlanPaymentDialog, type PlanToPay } from "./plan-payment-dialog"

/** Dias antes do vencimento em que o próximo mês já pode ser pago. */
const RENEW_FROM_DAYS = 7

/**
 * Planos do clube de assinatura no link público. O cliente assina com nome
 * e celular e paga online ou na loja, no primeiro atendimento.
 */
export function EstablishmentClubList({
  plans,
  payment,
}: {
  plans: PublicClubPlan[]
  payment: PaymentOptions
}) {
  const { slug } = useParams({ from: "/$slug" })
  const saved = useSavedCustomer(slug)
  const [choosing, setChoosing] = React.useState<
    (PlanToPay & { payOnly?: boolean }) | null
  >(null)

  const { data: membership } = useQuery({
    queryKey: ["public", "club", "me", slug, saved?.phone],
    queryFn: () => getMyClubMembership(slug, saved!.phone),
    enabled: !!saved?.phone,
  })

  const today = format(new Date(), "yyyy-MM-dd")
  // Falta a 1ª mensalidade ou o mês está acabando (sem cartão automático).
  const canPay =
    payment.online &&
    !!membership &&
    !membership.autoRenew &&
    (membership.status === "pending" ||
      !membership.paidUntil ||
      differenceInCalendarDays(
        parseISO(membership.paidUntil),
        parseISO(today)
      ) <= RENEW_FROM_DAYS)

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div>
        <h3 className="text-lg font-semibold text-foreground">Assinatura</h3>
        <p className="text-sm text-muted-foreground">
          Pague um valor fixo por mês e tenha os serviços inclusos. Escolha o
          plano{" "}
          {payment.online
            ? payment.store
              ? "e pague agora, no Pix ou cartão, ou na loja no primeiro atendimento."
              : "e pague agora, no Pix ou cartão."
            : "e agende o primeiro serviço normalmente. A primeira mensalidade é paga no estabelecimento nesse atendimento."}{" "}
          Você acompanha sua assinatura em Meus agendamentos.
        </p>
      </div>

      <OnlinePurchases slug={slug} kind="club" />

      {membership && (
        <div className="rounded-xl border border-primary/40 bg-primary/5 p-4 text-sm">
          <p className="font-semibold text-foreground">
            Sua assinatura: {membership.planName}
          </p>
          <p className="text-muted-foreground">
            {membership.status === "pending" || !membership.paidUntil
              ? `Agende normalmente: a 1ª mensalidade (${formatPriceFromCents(membership.price)}) é paga no estabelecimento no primeiro atendimento.`
              : membership.paidUntil >= today
                ? `Ativa até ${format(parseISO(membership.paidUntil), "dd/MM/yyyy")}.`
                : membership.autoRenew
                  ? "Renovando no cartão."
                  : `Venceu em ${format(parseISO(membership.paidUntil), "dd/MM/yyyy")}. ${payment.online ? "Pague para renovar." : "Renove no estabelecimento."}`}
          </p>
          {canPay && (
            <Button
              size="sm"
              className="mt-2 mr-2"
              onClick={() =>
                setChoosing({
                  kind: "club",
                  id: membership.planId,
                  name: membership.planName,
                  price: membership.price,
                  payOnly: true,
                })
              }
            >
              {membership.status === "pending"
                ? "Pagar agora"
                : "Pagar o próximo mês"}
            </Button>
          )}
          {membership.status === "pending" && saved?.phone && (
            <CancelPlanButton
              slug={slug}
              phone={saved.phone}
              name={membership.planName}
            />
          )}
        </div>
      )}

      <div className="space-y-4">
        {plans.map(plan => (
          <div
            key={plan.id}
            className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-start gap-4">
              <div className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                <Crown className="size-7 text-primary" />
              </div>
              <div className="min-w-0">
                <h4 className="font-medium text-card-foreground">
                  {plan.name}
                </h4>
                <p className="font-semibold text-foreground">
                  {formatPriceFromCents(plan.price)}
                  <span className="text-sm font-normal text-muted-foreground">
                    {" "}
                    / mês
                  </span>
                </p>
                <p className="text-sm text-muted-foreground">
                  {plan.monthlyLimit === null
                    ? "Serviços ilimitados"
                    : `Até ${plan.monthlyLimit} atendimentos por mês`}
                </p>
                <p className="text-sm">
                  Inclui:{" "}
                  {plan.services.length === 0
                    ? "todos os serviços"
                    : plan.services.join(", ")}
                </p>
                {plan.description && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {plan.description}
                  </p>
                )}
              </div>
            </div>
            <Button
              className="w-full sm:w-auto"
              disabled={!!membership}
              onClick={() =>
                setChoosing({
                  kind: "club",
                  id: plan.id,
                  name: plan.name,
                  price: plan.price,
                })
              }
            >
              Assinar
            </Button>
          </div>
        ))}
      </div>

      {choosing && (
        <PlanPaymentDialog
          slug={slug}
          plan={choosing}
          payment={payment}
          payOnly={choosing.payOnly}
          defaultName={saved?.name ?? ""}
          defaultPhone={saved?.phone ?? ""}
          onClose={() => setChoosing(null)}
        />
      )}
    </div>
  )
}
