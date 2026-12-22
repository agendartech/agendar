import { useQuery } from "@tanstack/react-query"
import { Crown, Gift } from "lucide-react"
import { getMyClubMembership, getMyPackageServices } from "@/http/public/club"
import { onlyNumbers } from "@/lib/utils"

/** Assinatura do cliente no salão (mesma consulta da aba Assinatura). */
export function useMyClubMembership(slug: string, phone?: string | null) {
  const digits = onlyNumbers(phone ?? "")
  return useQuery({
    queryKey: ["public", "club", "me", slug, digits],
    queryFn: () => getMyClubMembership(slug, digits),
    enabled: digits.length >= 10,
  })
}

export type IncludedKind = "club" | "package" | null

/**
 * Diz se o serviço sai sem cobrança para o cliente: pela assinatura (ativa
 * hoje, dentro do limite do mês e com o serviço no plano) ou, se não, pelo
 * saldo de um pacote já pago. A assinatura vem primeiro, como no agendamento.
 */
export function useClubIncluded(slug: string, phone?: string | null) {
  const digits = onlyNumbers(phone ?? "")
  const { data: membership } = useMyClubMembership(slug, phone)
  const { data: packageServiceIds } = useQuery({
    queryKey: ["public", "packages", "me", slug, digits],
    queryFn: () => getMyPackageServices(slug, digits),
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
    if (packageServiceIds?.includes(serviceId)) return "package"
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
