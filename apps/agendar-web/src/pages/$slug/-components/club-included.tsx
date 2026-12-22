import { useQuery } from "@tanstack/react-query"
import { Crown, Gift } from "lucide-react"
import { getMyClubMembership, getMyPackages } from "@/http/public/club"
import { formatPriceFromCents, onlyNumbers } from "@/lib/utils"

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
          ? `${kind.name}: ${formatPriceFromCents(kind.price)} no salão`
          : `1ª mensalidade: ${formatPriceFromCents(kind.price)} no salão`}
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
