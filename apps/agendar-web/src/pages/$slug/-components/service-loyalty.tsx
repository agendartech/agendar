import { useQuery } from "@tanstack/react-query"
import { Gift } from "lucide-react"
import {
  getPublicLoyalties,
  type PublicLoyaltyProgram,
} from "@/http/public/get-public-loyalties"
import { cn, formatPriceFromCents, onlyNumbers } from "@/lib/utils"

/** Programas em que o serviço junta pontos ou é o brinde. */
export function programsForService(
  programs: PublicLoyaltyProgram[],
  serviceId: string
) {
  return programs.filter(
    program =>
      program.serviceRewardId === serviceId ||
      program.rules.some(rule => rule.serviceId === serviceId)
  )
}

/** Programa com brinde já conquistado para este serviço. */
export function rewardForService(
  programs: PublicLoyaltyProgram[],
  serviceId: string
) {
  return programs.find(
    program =>
      program.serviceRewardId === serviceId &&
      program.customerPoints !== null &&
      program.customerPoints >= program.requiredPoints
  )
}

/** Selo "Fidelidade" do card do serviço. */
export function LoyaltyBadge() {
  return (
    <span className="inline-flex w-fit items-center gap-1 rounded-full bg-green-600 px-2 py-0.5 text-xs font-semibold text-white">
      <Gift className="size-3" />
      Fidelidade
    </span>
  )
}

/**
 * Cartão de fidelidade do serviço no link, como no PedeAí: a regra, os
 * carimbos do cliente identificado e quanto falta para o brinde.
 */
export function ServiceLoyaltyCard({
  program,
  serviceId,
}: {
  program: PublicLoyaltyProgram
  serviceId: string
}) {
  const rule = program.rules.find(item => item.serviceId === serviceId)
  const points = program.customerPoints
  const required = program.requiredPoints
  const earned = points !== null && points >= required
  const isReward = program.serviceRewardId === serviceId

  const stamps = rule ? Math.ceil(required / rule.points) : 0
  const marked = earned
    ? stamps
    : rule && points
      ? Math.min(Math.floor(points / rule.points), stamps)
      : 0

  // Título com a regra do programa; o progresso fica ao lado dos carimbos.
  const title = rule
    ? `Junte ${stamps} e ganhe 1 ${program.serviceRewardName} grátis`
    : `${required} pontos = 1 ${program.serviceRewardName} grátis`
  const earnedText = isReward
    ? `🎁 Seu próximo ${program.serviceRewardName} sai grátis!`
    : `🎁 1 ${program.serviceRewardName} grátis para usar!`

  return (
    <div className="min-w-0 space-y-1 rounded-lg border border-green-600/30 bg-green-600/5 px-2 py-1.5 text-xs">
      {/* Título inteiro (quebra se precisar), sem cortar o nome do brinde. */}
      <p className="flex min-w-0 items-start gap-1 text-[11px] font-semibold leading-tight text-green-700">
        <Gift className="mt-px size-3 shrink-0" />
        <span className="min-w-0 break-words">{title}</span>
      </p>
      {points !== null && rule && stamps <= 15 && (
        <div className="flex flex-wrap items-center gap-0.5" aria-hidden>
          {Array.from({ length: stamps }, (_, n) => (
            <span
              key={n}
              className={cn(
                "size-3 rounded-full border-[1.5px] border-green-600",
                n < marked && "bg-green-600"
              )}
            />
          ))}
          <span
            className={cn(
              "flex size-4 items-center justify-center rounded-full border-[1.5px] border-green-600",
              earned
                ? "bg-green-600 text-white"
                : "border-dashed text-green-600"
            )}
          >
            <Gift className="size-2.5" />
          </span>
          <span className="ml-0.5 text-[11px] font-semibold text-green-700">
            {earned ? "Brinde liberado!" : `${marked}/${stamps}`}
          </span>
        </div>
      )}
      {points !== null && (!rule || stamps > 15) && (
        <div className="h-2 overflow-hidden rounded-full bg-green-600/20">
          <div
            className="h-full rounded-full bg-green-600"
            style={{ width: `${Math.min(100, (points / required) * 100)}%` }}
          />
        </div>
      )}
      {earned && !(rule && stamps <= 15) && (
        <p className="truncate text-[11px] font-bold leading-tight text-green-700">
          {earnedText}
        </p>
      )}
      {points === null && (
        <p className="truncate text-[11px] leading-tight text-muted-foreground">
          Agende com seu celular para juntar carimbos.
        </p>
      )}
    </div>
  )
}

/**
 * Valor do serviço no resumo do agendamento. Com brinde de fidelidade
 * conquistado, avisa o cliente e mostra o serviço zerado.
 */
export function BookingPrice({
  slug,
  serviceId,
  price,
  phone,
  staff = false,
}: {
  slug: string
  serviceId?: string
  /** Centavos ("5000"). */
  price?: string
  phone?: string
  /** Quem lê é a equipe do salão, não o cliente. */
  staff?: boolean
}) {
  const digits = onlyNumbers(phone ?? "")
  const { data: programs = [] } = useQuery({
    queryKey: ["public", "loyalties", slug, digits],
    queryFn: () => getPublicLoyalties(slug, digits),
    enabled: digits.length >= 10,
  })
  const reward = serviceId ? rewardForService(programs, serviceId) : undefined

  if (!price) return null

  return (
    <>
      <p>
        <span className="font-medium">Valor:</span>{" "}
        {reward ? (
          <>
            <span className="font-semibold text-green-700">R$ 0,00</span>{" "}
            <span className="text-muted-foreground line-through">
              {formatPriceFromCents(price)}
            </span>
          </>
        ) : (
          formatPriceFromCents(price)
        )}
      </p>
      {reward && (
        <div className="flex items-start gap-2 rounded-lg border border-green-600/30 bg-green-600/5 p-3 text-green-800">
          <Gift className="mt-0.5 size-4 shrink-0" />
          <span>
            <span className="block font-semibold">
              {staff ? "O cliente ganhou" : "Você ganhou"} um brinde da
              fidelidade!
            </span>
            Este {reward.serviceRewardName} sai grátis:{" "}
            {staff ? "ele juntou" : "você juntou"} {reward.customerPoints} de{" "}
            {reward.requiredPoints} pontos em "{reward.name}".
          </span>
        </div>
      )}
    </>
  )
}
