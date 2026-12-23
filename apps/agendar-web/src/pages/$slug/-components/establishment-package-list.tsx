import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "@tanstack/react-router"
import { Gift, Loader2, Search } from "lucide-react"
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
import { buyPackage, getMyPackages } from "@/http/public/club"
import type { PublicPackage } from "@/http/public/get-public-packages"
import { saveCustomer, useSavedCustomer } from "@/lib/customer-session"
import { getErrorMessage } from "@/lib/error-message"
import { maskPhone } from "@/lib/masks"
import { formatPriceFromCents, onlyNumbers } from "@/lib/utils"
import { CancelPlanButton } from "./cancel-plan-button"

/**
 * Pacotes no link público, no mesmo fluxo da assinatura: o cliente escolhe com
 * nome e celular e agenda pela lista de serviços normal. A comanda do primeiro
 * atendimento cobra o pacote; os próximos saem do saldo.
 */
export function EstablishmentPackagesList({
  packages,
}: {
  packages: PublicPackage[]
}) {
  const { slug } = useParams({ from: "/$slug" })
  const saved = useSavedCustomer(slug)
  const digits = onlyNumbers(saved?.phone ?? "")
  const [searchTerm, setSearchTerm] = React.useState("")
  const [buying, setBuying] = React.useState<PublicPackage | null>(null)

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
          Escolha o pacote e agende o primeiro serviço normalmente. O valor do
          pacote é pago no salão nesse atendimento e você pode acompanhar seu
          saldo de serviços em Meus agendamentos.
        </p>
      </div>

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
                salão no primeiro atendimento.
              </p>
              <CancelPlanButton
                slug={slug}
                phone={digits}
                name={item.name}
                packageId={item.packageId}
              />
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
            onBuy={() => setBuying(pkg)}
          />
        ))}
        {filteredPackages.length === 0 && searchTerm.trim() && (
          <div className="text-center py-8 text-muted-foreground">
            Nenhum pacote encontrado para "{searchTerm}"
          </div>
        )}
      </div>

      {buying && (
        <BuyDialog
          slug={slug}
          pkg={buying}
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

function BuyDialog({
  slug,
  pkg,
  defaultName,
  defaultPhone,
  onClose,
}: {
  slug: string
  pkg: PublicPackage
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

  const buy = useMutation({
    mutationFn: () =>
      buyPackage(slug, pkg.id, { name: name.trim(), phone: digits }),
    onSuccess: () => {
      saveCustomer(slug, { phone: digits, name })
      queryClient.invalidateQueries({ queryKey: ["public", "packages", "me"] })
      toast.success(
        "Pacote escolhido! Agende o primeiro serviço e pague no salão."
      )
      onClose()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Escolher {pkg.name}</DialogTitle>
          <DialogDescription>
            {formatPriceFromCents(pkg.price)}, pago no salão no primeiro
            atendimento. Depois de escolher, agende os serviços normalmente.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="package-buy-name">Nome (obrigatório)</Label>
            <Input
              id="package-buy-name"
              value={name}
              onChange={event => setName(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="package-buy-phone">Celular (obrigatório)</Label>
            <Input
              id="package-buy-phone"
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
              name.trim().length < 2 || digits.length < 10 || buy.isPending
            }
            onClick={() => buy.mutate()}
          >
            {buy.isPending && <Loader2 className="size-4 animate-spin" />}
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
