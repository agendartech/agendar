import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "@tanstack/react-router"
import { format, parseISO } from "date-fns"
import { Crown, Loader2 } from "lucide-react"
import React from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  getMyClubMembership,
  type PublicClubPlan,
  subscribeToClub,
} from "@/http/public/club"
import { saveCustomer, useSavedCustomer } from "@/lib/customer-session"
import { getErrorMessage } from "@/lib/error-message"
import { maskPhone } from "@/lib/masks"
import { formatPriceFromCents, onlyNumbers } from "@/lib/utils"
import { CancelPlanButton } from "./cancel-plan-button"

/**
 * Planos do clube de assinatura no link público. O cliente assina com nome
 * e celular; a assinatura fica aguardando o pagamento no salão.
 */
export function EstablishmentClubList({ plans }: { plans: PublicClubPlan[] }) {
  const { slug } = useParams({ from: "/$slug" })
  const saved = useSavedCustomer(slug)
  const [choosing, setChoosing] = React.useState<PublicClubPlan | null>(null)

  const { data: membership } = useQuery({
    queryKey: ["public", "club", "me", slug, saved?.phone],
    queryFn: () => getMyClubMembership(slug, saved!.phone),
    enabled: !!saved?.phone,
  })

  const today = format(new Date(), "yyyy-MM-dd")

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div>
        <h3 className="text-lg font-semibold text-foreground">Assinatura</h3>
        <p className="text-sm text-muted-foreground">
          Pague um valor fixo por mês e tenha os serviços inclusos. Escolha o
          plano e agende o primeiro serviço normalmente. A primeira mensalidade
          é paga no salão nesse atendimento e você pode acompanhar sua
          assinatura em Meus agendamentos.
        </p>
      </div>

      {membership && (
        <div className="rounded-xl border border-primary/40 bg-primary/5 p-4 text-sm">
          <p className="font-semibold text-foreground">
            Sua assinatura: {membership.planName}
          </p>
          <p className="text-muted-foreground">
            {membership.status === "pending" || !membership.paidUntil
              ? `Agende normalmente: a 1ª mensalidade (${formatPriceFromCents(membership.price)}) é paga no salão no primeiro atendimento.`
              : membership.paidUntil >= today
                ? `Ativa até ${format(parseISO(membership.paidUntil), "dd/MM/yyyy")}.`
                : `Venceu em ${format(parseISO(membership.paidUntil), "dd/MM/yyyy")}. Renove no salão.`}
          </p>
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
              onClick={() => setChoosing(plan)}
            >
              Assinar
            </Button>
          </div>
        ))}
      </div>

      {choosing && (
        <SubscribeDialog
          slug={slug}
          plan={choosing}
          defaultName={saved?.name ?? ""}
          defaultPhone={saved?.phone ?? ""}
          onClose={() => setChoosing(null)}
        />
      )}
    </div>
  )
}

function SubscribeDialog({
  slug,
  plan,
  defaultName,
  defaultPhone,
  onClose,
}: {
  slug: string
  plan: PublicClubPlan
  defaultName: string
  defaultPhone: string
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = React.useState(defaultName)
  const [phone, setPhone] = React.useState(
    defaultPhone ? maskPhone(defaultPhone) : ""
  )
  const digits = onlyNumbers(phone)

  const subscribe = useMutation({
    mutationFn: () =>
      subscribeToClub(slug, {
        planId: plan.id,
        name: name.trim(),
        phone: digits,
      }),
    onSuccess: () => {
      saveCustomer(slug, { phone: digits, name })
      queryClient.invalidateQueries({ queryKey: ["public", "club", "me"] })
      toast.success(
        "Assinatura feita! Agende o primeiro serviço e pague no salão."
      )
      onClose()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Assinar {plan.name}</DialogTitle>
          <DialogDescription>
            {formatPriceFromCents(plan.price)} por mês. Agende os serviços
            normalmente: a 1ª mensalidade é paga no salão no primeiro
            atendimento, e a assinatura é ativada.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="club-sub-name">Nome (obrigatório)</Label>
            <Input
              id="club-sub-name"
              value={name}
              onChange={event => setName(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="club-sub-phone">Celular (obrigatório)</Label>
            <Input
              id="club-sub-phone"
              inputMode="tel"
              placeholder="(11) 99999-9999"
              value={phone}
              onChange={event => setPhone(maskPhone(event.target.value))}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Voltar
          </Button>
          <Button
            disabled={
              name.trim().length < 2 ||
              digits.length < 10 ||
              subscribe.isPending
            }
            onClick={() => subscribe.mutate()}
          >
            {subscribe.isPending && <Loader2 className="size-4 animate-spin" />}
            Confirmar assinatura
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
