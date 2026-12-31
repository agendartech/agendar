import { useNavigate, useParams } from "@tanstack/react-router"
import { Clock, Scissors, Search } from "lucide-react"
import React from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { PublicLoyaltyProgram } from "@/http/public/get-public-loyalties"
import type { PublicService } from "@/http/public/get-public-services"
import { cn, formatPriceFromCents } from "@/lib/utils"
import {
  ClubIncludedBadge,
  type IncludedKind,
  type PlanBalance,
  PlanBalanceCard,
} from "./club-included"
import {
  LoyaltyBadge,
  programsForService,
  ServiceLoyaltyCard,
} from "./service-loyalty"

export function EstablishmentServicesList({
  services,
  loyalties = [],
  isIncludedInClub = () => null,
  planBalance = () => null,
  onSelect,
}: {
  services: PublicService[]
  /** Programas de fidelidade, com os pontos do cliente lembrado. */
  loyalties?: PublicLoyaltyProgram[]
  /** Serviço coberto pela assinatura ativa do cliente lembrado. */
  isIncludedInClub?: (serviceId: string) => IncludedKind
  /** Saldo do pacote ou assinatura do cliente no serviço. */
  planBalance?: (serviceId: string) => PlanBalance | null
  /** No painel ("Incluir na agenda"), no lugar de abrir o link. */
  onSelect?: (service: PublicService) => void
}) {
  const [searchTerm, setSearchTerm] = React.useState("")

  const filteredServices = React.useMemo(() => {
    if (!searchTerm.trim()) return services

    return services.filter(
      service =>
        service.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        service.description?.toLowerCase().includes(searchTerm.toLowerCase())
    )
  }, [services, searchTerm])

  return (
    <div className="p-4 sm:p-6">
      <h3 className="text-lg font-semibold mb-4 text-foreground">Serviços</h3>

      <div className="relative mb-6">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Pesquisar"
          className="pl-10 bg-background border-border text-foreground"
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
        />
      </div>

      <div
        className={cn(
          "space-y-4",
          // No painel, duas colunas no computador; no link do cliente, uma.
          onSelect && "lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0"
        )}
      >
        {filteredServices.map(service => (
          <ServiceItem
            key={service.id}
            service={service}
            programs={programsForService(loyalties, service.id)}
            includedInClub={isIncludedInClub(service.id)}
            balance={planBalance(service.id)}
            onSelect={onSelect}
          />
        ))}
        {filteredServices.length === 0 && searchTerm.trim() && (
          <div className="text-center py-8 text-muted-foreground lg:col-span-full">
            Nenhum serviço encontrado para "{searchTerm}"
          </div>
        )}
      </div>
    </div>
  )
}

function ServiceItem({
  service,
  programs,
  includedInClub,
  balance,
  onSelect,
}: {
  service: PublicService
  programs: PublicLoyaltyProgram[]
  includedInClub: IncludedKind
  balance: PlanBalance | null
  onSelect?: (service: PublicService) => void
}) {
  const navigate = useNavigate()
  const { slug } = useParams({ strict: false })

  const formattedPrice = formatPriceFromCents(service.price)
  const formattedDuration = `${service.durationInMinutes} min`

  function open() {
    if (onSelect) return onSelect(service)
    if (!slug) return
    navigate({
      to: "/$slug/scheduling",
      params: { slug },
      search: {
        professionalId: undefined,
        serviceId: service.id,
        packageId: undefined,
      },
    })
  }

  return (
    <div
      className={cn(
        "cursor-pointer transition hover:border-primary/50 flex flex-col gap-3 p-4 bg-card rounded-xl border border-border",
        !balance && programs.length > 0 && "border-green-600/60 border-[1.5px]"
      )}
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={e => {
        if (e.key === "Enter") open()
      }}
    >
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-center gap-4 w-full sm:w-auto">
          <div className="flex-shrink-0">
            {service.image ? (
              <img
                src={service.image}
                alt={service.name}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg object-cover"
              />
            ) : (
              <div className="w-16 h-16 sm:w-20 sm:h-20 bg-primary/10 rounded-lg flex items-center justify-center">
                <Scissors className="w-8 h-8 text-primary" />
              </div>
            )}
          </div>

          <div className="flex flex-col min-w-0 flex-1">
            {!balance && programs.length > 0 && <LoyaltyBadge />}
            <h4 className="font-medium text-card-foreground text-base sm:text-lg">
              {service.name}
            </h4>
            {service.description && (
              <p className="text-sm text-muted-foreground line-clamp-2 sm:line-clamp-3">
                {service.description}
              </p>
            )}
            {includedInClub && (
              <ClubIncludedBadge className="mt-2 w-fit" kind={includedInClub} />
            )}
            <div className="flex flex-row gap-4 items-center mt-2">
              <p
                className={cn(
                  "text-sm sm:text-base font-semibold text-green-600",
                  includedInClub && "text-muted-foreground line-through"
                )}
              >
                {formattedPrice}
              </p>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Clock className="w-4 h-4" />
                <span>{formattedDuration}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto">
          {/* Serviço do pacote ou da assinatura não junta fidelidade: o
              cartão mostra o saldo do plano no lugar. */}
          {balance ? (
            <div className="min-w-0 flex-1 sm:max-w-xs">
              <PlanBalanceCard balance={balance} />
            </div>
          ) : (
            programs.length > 0 && (
              <div className="min-w-0 flex-1 space-y-1.5 sm:max-w-xs">
                {programs.map(program => (
                  <ServiceLoyaltyCard
                    key={program.id}
                    program={program}
                    serviceId={service.id}
                  />
                ))}
              </div>
            )
          )}
          <Button
            className="shrink-0"
            onClick={e => {
              e.stopPropagation()
              open()
            }}
          >
            Agendar
          </Button>
        </div>
      </div>
    </div>
  )
}
