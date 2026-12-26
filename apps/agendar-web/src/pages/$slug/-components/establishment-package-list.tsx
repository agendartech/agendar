import { useQuery } from "@tanstack/react-query"
import { useParams } from "@tanstack/react-router"
import { Gift, Search } from "lucide-react"
import React from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { getMyPackages } from "@/http/public/club"
import type { PublicPackage } from "@/http/public/get-public-packages"
import type { PaymentOptions } from "@/http/public/online-payments"
import { useSavedCustomer } from "@/lib/customer-session"
import { formatPriceFromCents, onlyNumbers } from "@/lib/utils"
import { CancelPlanButton } from "./cancel-plan-button"
import { OnlinePurchases } from "./online-purchases"
import { PlanPaymentDialog, type PlanToPay } from "./plan-payment-dialog"

/**
 * Pacotes no link público, no mesmo fluxo da assinatura: o cliente escolhe com
 * nome e celular e agenda pela lista de serviços normal. Paga online na hora ou
 * na comanda do primeiro atendimento; os próximos saem do saldo.
 */
export function EstablishmentPackagesList({
  packages,
  payment,
}: {
  packages: PublicPackage[]
  payment: PaymentOptions
}) {
  const { slug } = useParams({ from: "/$slug" })
  const saved = useSavedCustomer(slug)
  const digits = onlyNumbers(saved?.phone ?? "")
  const [searchTerm, setSearchTerm] = React.useState("")
  const [buying, setBuying] = React.useState<
    (PlanToPay & { payOnly?: boolean }) | null
  >(null)

  const { data: mine } = useQuery({
    queryKey: ["public", "packages", "me", slug, digits],
    queryFn: () => getMyPackages(slug, digits),
    enabled: digits.length >= 10,
  })
  const pendingIds = new Set(mine?.pending.map(item => item.packageId))

  const filteredPackages = React.useMemo(() => {
    if (!searchTerm.trim()) return packages

    return packages.filter(
      pkg =>
        pkg.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        pkg.description?.toLowerCase().includes(searchTerm.toLowerCase())
    )
  }, [packages, searchTerm])

  return (
    <div className="p-4 sm:p-6">
      <div className="mb-4">
        <h3 className="text-lg font-semibold text-foreground">
          Pacotes de serviços
        </h3>
        <p className="text-sm text-muted-foreground">
          {payment.online
            ? payment.store
              ? "Escolha o pacote e pague agora, no Pix ou cartão, ou na loja no primeiro atendimento."
              : "Escolha o pacote e pague agora, no Pix ou cartão."
            : "Escolha o pacote e agende o primeiro serviço normalmente. O valor do pacote é pago no estabelecimento nesse atendimento."}{" "}
          Você acompanha seu saldo de serviços em Meus agendamentos.
        </p>
      </div>

      <OnlinePurchases slug={slug} kind="package" className="mb-4" />

      {mine && mine.pending.length > 0 && (
        <div className="mb-4 space-y-3">
          {mine.pending.map(item => (
            <div
              key={item.packageId}
              className="rounded-xl border border-primary/40 bg-primary/5 p-4 text-sm"
            >
              <p className="font-semibold text-foreground">{item.name}</p>
              <p className="text-muted-foreground">
                Agende os serviços normalmente. O valor do pacote é pago no
                estabelecimento no primeiro atendimento.
              </p>
              <div className="flex flex-wrap items-end gap-2">
                {payment.online && (
                  <Button
                    size="sm"
                    onClick={() =>
                      setBuying({
                        kind: "package",
                        id: item.packageId,
                        name: item.name,
                        price: item.price,
                        payOnly: true,
                      })
                    }
                  >
                    Pagar agora
                  </Button>
                )}
                <CancelPlanButton
                  slug={slug}
                  phone={digits}
                  name={item.name}
                  packageId={item.packageId}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="relative mb-6">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Pesquisar"
          className="pl-10 bg-background border-border text-foreground"
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
        />
      </div>

      <div className="space-y-4">
        {filteredPackages.map(pkg => (
          <PackageItem
            key={pkg.id}
            pkg={pkg}
            pending={pendingIds.has(pkg.id)}
            onBuy={() =>
              setBuying({
                kind: "package",
                id: pkg.id,
                name: pkg.name,
                price: pkg.price,
              })
            }
          />
        ))}
        {filteredPackages.length === 0 && searchTerm.trim() && (
          <div className="text-center py-8 text-muted-foreground">
            Nenhum pacote encontrado para "{searchTerm}"
          </div>
        )}
      </div>

      {buying && (
        <PlanPaymentDialog
          slug={slug}
          plan={buying}
          payment={payment}
          payOnly={buying.payOnly}
          defaultName={saved?.name ?? ""}
          defaultPhone={saved?.phone ?? ""}
          onClose={() => setBuying(null)}
        />
      )}
    </div>
  )
}

function PackageItem({
  pkg,
  pending,
  onBuy,
}: {
  pkg: PublicPackage
  pending: boolean
  onBuy: () => void
}) {
  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 p-4 bg-card rounded-xl border border-border">
      <div className="flex items-center gap-4 w-full sm:w-auto">
        {pkg.image ? (
          <img
            src={pkg.image}
            alt={pkg.name}
            className="w-20 h-20 sm:w-24 sm:h-24 rounded-lg object-cover"
          />
        ) : (
          <div className="w-20 h-20 sm:w-24 sm:h-24 bg-primary/10 rounded-lg flex items-center justify-center shrink-0">
            <Gift className="w-10 h-10 text-primary" />
          </div>
        )}
        <div className="flex flex-col">
          <h4 className="font-medium text-card-foreground text-base sm:text-lg">
            {pkg.name}
          </h4>
          {pkg.description && (
            <p className="text-sm text-muted-foreground line-clamp-2 sm:line-clamp-3">
              {pkg.description}
            </p>
          )}
          {pkg.items && pkg.items.length > 0 && (
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {pkg.items.map(item => (
                <li
                  key={item.serviceName}
                  className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"
                >
                  {item.quantity}× {item.serviceName}
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm sm:text-base font-semibold text-foreground mt-1">
            {formatPriceFromCents(pkg.price)}
          </p>
        </div>
      </div>
      <div className="flex items-center justify-end gap-4 w-full sm:w-auto">
        <Button className="w-full sm:w-auto" disabled={pending} onClick={onBuy}>
          {pending ? "Pacote escolhido" : "Escolher pacote"}
        </Button>
      </div>
    </div>
  )
}
