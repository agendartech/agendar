import { useQuery } from "@tanstack/react-query"
import { Crown } from "lucide-react"
import { getMyClubMembership } from "@/http/public/club"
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

/**
 * Diz se o serviço sai pela assinatura do cliente: ativa hoje, dentro do
 * limite do mês e com o serviço no plano.
 */
export function useClubIncluded(slug: string, phone?: string | null) {
  const { data: membership } = useMyClubMembership(slug, phone)
  return (serviceId: string) =>
    !!membership?.covered &&
    (membership.serviceIds === null ||
      membership.serviceIds.includes(serviceId))
}

export function ClubIncludedBadge({ className }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary ${className ?? ""}`}
    >
      <Crown className="size-3" />
      Incluso na sua assinatura
    </span>
  )
}
