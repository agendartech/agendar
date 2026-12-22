import { useQuery } from "@tanstack/react-query"
import { format, parseISO } from "date-fns"
import { Crown, Gift } from "lucide-react"
import { getMyClubMembership, getMyPackages } from "@/http/public/club"
import { cn, formatPriceFromCents, onlyNumbers } from "@/lib/utils"

/** Assinatura do cliente no salão (mesma consulta da aba Assinatura). */
export function useMyClubMembership(slug: string, phone?: string | null) {
  const digits = onlyNumbers(phone ?? "")
  return useQuery({
    queryKey: ["public", "club", "me", slug, digits],
    queryFn: () => getMyClubMembership(slug, digits),
    enabled: digits.length >= 10,
  })
}

/**
 * "club"/"package": o serviço sai sem cobrança. Objeto com `first`: plano
 * escolhido e ainda não pago; o serviço é o primeiro atendimento dele e o
 * cliente paga no salão o valor do plano (mensalidade ou pacote), em vez do
 * preço avulso.
 */
export type IncludedKind =
  | "club"
  | "package"
  | { first: "club" | "package"; name: string; price: string }
  | null

/**
 * Diz se o serviço sai sem cobrança para o cliente: pela assinatura (ativa
 * hoje, dentro do limite do mês e com o serviço no plano) ou, se não, pelo
 * saldo de um pacote já pago. A assinatura vem primeiro, como no agendamento.
 * Plano escolhido e ainda não pago devolve o valor a pagar no salão.
 */
export function useClubIncluded(slug: string, phone?: string | null) {
  const digits = onlyNumbers(phone ?? "")
  const { data: membership } = useMyClubMembership(slug, phone)
  const { data: myPackages } = useQuery({
    queryKey: ["public", "packages", "me", slug, digits],
    queryFn: () => getMyPackages(slug, digits),
    enabled: digits.length >= 10,
  })
  return (serviceId: string): IncludedKind => {
    if (
      membership?.covered &&
      (membership.serviceIds === null ||
        membership.serviceIds.includes(serviceId))
    ) {
      return "club"
    }
    if (myPackages?.serviceIds.includes(serviceId)) return "package"
    const pendingPackage = myPackages?.pending.find(pkg =>
      pkg.serviceIds.includes(serviceId)
    )
    if (pendingPackage?.booked) return "package"
    if (
      membership?.status === "pending" &&
      (membership.serviceIds === null ||
        membership.serviceIds.includes(serviceId))
    ) {
      return {
        first: "club",
        name: membership.planName,
        price: membership.price,
      }
    }
    if (pendingPackage) {
      return {
        first: "package",
        name: pendingPackage.name,
        price: pendingPackage.price,
      }
    }
    return null
  }
}

export function ClubIncludedBadge({
  className,
  kind = "club",
}: {
  className?: string
  kind?: IncludedKind
}) {
  if (kind && typeof kind === "object") {
    const Icon = kind.first === "package" ? Gift : Crown
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 ${className ?? ""}`}
      >
        <Icon className="size-3 shrink-0" />
        {kind.first === "package"
          ? `Pacote: ${formatPriceFromCents(kind.price)} no salão`
          : `Assinatura: 1ª mensalidade ${formatPriceFromCents(kind.price)} no salão`}
      </span>
    )
  }
  const Icon = kind === "package" ? Gift : Crown
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary ${className ?? ""}`}
    >
      <Icon className="size-3" />
      {kind === "package"
        ? "Incluso no seu pacote"
        : "Incluso na sua assinatura"}
    </span>
  )
}

/** Saldo do plano do cliente num serviço, para o cartão no lugar da fidelidade. */
export type PlanBalance =
  | {
      kind: "club"
      name: string
      /** null = ilimitado. */
      limit: number | null
      used: number
      paidUntil: string
      /** Aguardando o 1º pagamento: valor da mensalidade (centavos). */
      pendingPrice?: string
    }
  | {
      kind: "package"
      name: string
      remaining: number
      total: number
      /** Aguardando pagamento: valor do pacote (centavos). */
      pendingPrice?: string
    }

/**
 * Saldo que o cliente ainda tem no serviço: assinatura ativa hoje que cobre o
 * serviço (usada primeiro) ou pacote pago com sessões restantes. Plano
 * escolhido e ainda não pago também aparece, com o que o cliente terá ao
 * pagar no primeiro atendimento.
 */
export function usePlanBalance(slug: string, phone?: string | null) {
  const digits = onlyNumbers(phone ?? "")
  const { data: membership } = useMyClubMembership(slug, phone)
  const { data: myPackages } = useQuery({
    queryKey: ["public", "packages", "me", slug, digits],
    queryFn: () => getMyPackages(slug, digits),
    enabled: digits.length >= 10,
  })
  const today = format(new Date(), "yyyy-MM-dd")
  return (serviceId: string): PlanBalance | null => {
    if (
      membership?.status === "active" &&
      membership.paidUntil &&
      membership.paidUntil >= today &&
      (membership.serviceIds === null ||
        membership.serviceIds.includes(serviceId))
    ) {
      return {
        kind: "club",
        name: membership.planName,
        limit: membership.monthlyLimit,
        used: membership.usedThisMonth ?? 0,
        paidUntil: membership.paidUntil,
      }
    }
    const pkg = myPackages?.packages?.find(item =>
      item.serviceIds.includes(serviceId)
    )
    if (pkg) {
      return {
        kind: "package",
        name: pkg.name,
        remaining: pkg.remaining,
        total: pkg.total,
      }
    }
    if (
      membership?.status === "pending" &&
      (membership.serviceIds === null ||
        membership.serviceIds.includes(serviceId))
    ) {
      return {
        kind: "club",
        name: membership.planName,
        limit: membership.monthlyLimit,
        used: 0,
        paidUntil: "",
        pendingPrice: membership.price,
      }
    }
    const pending = myPackages?.pending?.find(item =>
      item.serviceIds.includes(serviceId)
    )
    if (pending) {
      return {
        kind: "package",
        name: pending.name,
        remaining: pending.total,
        total: pending.total,
        // Primeira sessão já marcada: o valor sai nela; senão, a cobrar.
        pendingPrice: pending.price,
      }
    }
    return null
  }
}

/**
 * Cartão do plano no serviço, no mesmo estilo do cartão de fidelidade: quanto
 * o cliente ainda tem do pacote ou da assinatura. Bolinhas preenchidas são as
 * já usadas; com muitas sessões, só o número.
 */
export function PlanBalanceCard({ balance }: { balance: PlanBalance }) {
  const Icon = balance.kind === "package" ? Gift : Crown
  const total = balance.kind === "package" ? balance.total : balance.limit
  const used =
    balance.kind === "package"
      ? balance.total - balance.remaining
      : Math.min(balance.used, balance.limit ?? balance.used)
  const remaining = total === null ? null : Math.max(0, total - used)
  const pending = !!balance.pendingPrice
  const title = pending
    ? balance.kind === "package"
      ? `${balance.name}: ${total} sessões`
      : total === null
        ? `${balance.name}: ilimitado no mês`
        : `${balance.name}: ${total} atendimentos por mês`
    : balance.kind === "package"
      ? `${balance.name}: restam ${remaining} de ${total}`
      : remaining === null
        ? `${balance.name}: ilimitado`
        : `${balance.name}: restam ${remaining} de ${total} no mês`

  return (
    <div className="min-w-0 space-y-1 rounded-lg border border-primary/30 bg-primary/5 px-2 py-1.5 text-xs">
      <p className="flex min-w-0 items-start gap-1 text-[11px] font-semibold leading-tight text-primary">
        <Icon className="mt-px size-3 shrink-0" />
        <span className="min-w-0 break-words">{title}</span>
      </p>
      {total !== null && total <= 15 && (
        <div className="flex flex-wrap items-center gap-0.5" aria-hidden>
          {Array.from({ length: total }, (_, n) => (
            <span
              key={n}
              className={cn(
                "size-3 rounded-full border-[1.5px] border-primary",
                n < used && "bg-primary"
              )}
            />
          ))}
          {!pending && (
            <span className="ml-0.5 text-[11px] font-semibold text-primary">
              {used}/{total} usados
            </span>
          )}
        </div>
      )}
      {pending && balance.pendingPrice && (
        <p className="text-[11px] leading-tight text-muted-foreground">
          Ativa ao pagar {formatPriceFromCents(balance.pendingPrice)} no 1º
          atendimento
        </p>
      )}
      {balance.kind === "club" && !pending && (
        <p className="truncate text-[11px] leading-tight text-muted-foreground">
          Ativa até {format(parseISO(balance.paidUntil), "dd/MM/yyyy")}
        </p>
      )}
    </div>
  )
}
