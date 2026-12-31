import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { format } from "date-fns"
import { Loader2, Search, UserPlus } from "lucide-react"
import { useDeferredValue, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { ClubPaymentType } from "@/http/club/club"
import {
  cancelPackagePurchase,
  getPackagePurchases,
  type PackagePurchase,
  payPackagePurchase,
  sellPackage,
} from "@/http/packages/purchases"
import { searchSaleCustomers } from "@/http/products/sales"
import { getErrorMessage } from "@/lib/error-message"
import { maskPhone } from "@/lib/masks"
import { formatPriceFromCents } from "@/lib/utils"
import type { Package } from "@/lib/validations/package"

const today = () => format(new Date(), "yyyy-MM-dd")

/**
 * Clientes com pacote, no mesmo fluxo da assinatura: quem comprou pelo link
 * (ou foi vendido aqui) fica aguardando pagamento; ao registrar o pagamento o
 * pacote é ativado e as sessões são agendadas normalmente.
 */
export function PackagePurchases({ packages }: { packages: Package[] }) {
  const queryClient = useQueryClient()
  const { data: purchases = [] } = useQuery({
    queryKey: ["packages", "purchases"],
    queryFn: getPackagePurchases,
  })
  const [paying, setPaying] = useState<PackagePurchase | null>(null)
  const [selling, setSelling] = useState(false)
  const activePackages = packages.filter(pkg => pkg.active)

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["packages", "purchases"] })

  const cancel = useMutation({
    mutationFn: cancelPackagePurchase,
    onSuccess: () => {
      toast.success("Compra cancelada")
      refresh()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  return (
    <section className="mt-10 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Clientes com pacote</h2>
        <Button
          size="sm"
          variant="outline"
          disabled={activePackages.length === 0}
          onClick={() => setSelling(true)}
        >
          <UserPlus className="size-4" /> Vender pacote
        </Button>
      </div>
      {purchases.length === 0 ? (
        <p className="rounded-md border p-4 text-sm text-muted-foreground">
          Nenhum cliente com pacote ainda. Quem comprar pelo seu link aparece
          aqui aguardando o pagamento.
        </p>
      ) : (
        <ul className="divide-y rounded-md border">
          {purchases.map(purchase => (
            <li key={purchase.id} className="space-y-2 p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {purchase.customer.name}
                  </p>
                  <p className="text-muted-foreground">
                    {maskPhone(purchase.customer.phoneNumber)} ·{" "}
                    {purchase.package.name} ·{" "}
                    {formatPriceFromCents(purchase.package.price)}
                  </p>
                </div>
                <Badge
                  className={`shrink-0 ${purchase.paid ? "bg-green-600" : "bg-amber-500"}`}
                >
                  {purchase.paid
                    ? `Ativo · ${purchase.remainingSessions} de ${purchase.totalSessions}`
                    : "Aguardando pagamento"}
                </Badge>
              </div>
              {!purchase.paid && (
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => setPaying(purchase)}>
                    Registrar pagamento
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    disabled={cancel.isPending}
                    onClick={() => cancel.mutate(purchase.id)}
                  >
                    Cancelar
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {paying && (
        <PayDialog
          purchase={paying}
          onClose={() => setPaying(null)}
          onSaved={refresh}
        />
      )}
      {selling && (
        <SellDialog
          packages={activePackages}
          onClose={() => setSelling(false)}
          onSaved={refresh}
        />
      )}
    </section>
  )
}

function PayDialog({
  purchase,
  onClose,
  onSaved,
}: {
  purchase: PackagePurchase
  onClose: () => void
  onSaved: () => void
}) {
  const [paymentType, setPaymentType] = useState<ClubPaymentType>("pix")
  const pay = useMutation({
    mutationFn: () =>
      payPackagePurchase({ id: purchase.id, paymentType, date: today() }),
    onSuccess: ({ linked }) => {
      toast.success(
        linked > 0
          ? `Pacote ativado. ${linked} agendamento(s) já marcado(s) passaram a usar o pacote.`
          : "Pacote ativado"
      )
      onSaved()
      onClose()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Registrar pagamento</DialogTitle>
          <DialogDescription>
            {purchase.customer.name} · {purchase.package.name} ·{" "}
            {formatPriceFromCents(purchase.package.price)}. O pacote é ativado e
            as sessões passam a sair do saldo ao agendar.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <Label>Forma de pagamento</Label>
          <Select
            value={paymentType}
            onValueChange={value => setPaymentType(value as ClubPaymentType)}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="pix">Pix</SelectItem>
              <SelectItem value="credit_card">Cartão de Crédito</SelectItem>
              <SelectItem value="debit_card">Cartão de Débito</SelectItem>
              <SelectItem value="cash">Dinheiro</SelectItem>
              <SelectItem value="other">Outro</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Voltar
          </Button>
          <Button disabled={pay.isPending} onClick={() => pay.mutate()}>
            {pay.isPending && <Loader2 className="size-4 animate-spin" />}
            Confirmar pagamento
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SellDialog({
  packages,
  onClose,
  onSaved,
}: {
  packages: Package[]
  onClose: () => void
  onSaved: () => void
}) {
  const [search, setSearch] = useState("")
  const [customerId, setCustomerId] = useState<string | null>(null)
  const [packageId, setPackageId] = useState(packages[0]?.id ?? "")
  const deferred = useDeferredValue(search.trim())
  const { data: customers = [], isFetching } = useQuery({
    queryKey: ["sale-customers", deferred],
    queryFn: () => searchSaleCustomers(deferred),
  })

  const sell = useMutation({
    mutationFn: () => sellPackage({ customerId: customerId!, packageId }),
    onSuccess: () => {
      toast.success("Pacote vendido. Registre o pagamento para ativar.")
      onSaved()
      onClose()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="overflow-x-hidden">
        <DialogHeader>
          <DialogTitle>Vender pacote</DialogTitle>
          <DialogDescription>
            Escolha o cliente e o pacote. Ele fica aguardando o pagamento.
          </DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-3">
          <div className="relative">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Buscar cliente por nome ou celular"
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
          </div>
          <ul className="max-h-48 divide-y overflow-y-auto rounded-md border">
            {isFetching && customers.length === 0 ? (
              <li className="flex justify-center p-3">
                <Loader2 className="size-4 animate-spin" />
              </li>
            ) : (
              customers.map(customer => (
                <li key={customer.id}>
                  <button
                    type="button"
                    className={`flex w-full items-center justify-between gap-3 p-3 text-left text-sm hover:bg-muted ${
                      customerId === customer.id ? "bg-primary/10" : ""
                    }`}
                    onClick={() => setCustomerId(customer.id)}
                  >
                    <span className="truncate font-medium">
                      {customer.name}
                    </span>
                    <span className="shrink-0 text-muted-foreground">
                      {maskPhone(customer.phoneNumber)}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
          <Select value={packageId} onValueChange={setPackageId}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Pacote" />
            </SelectTrigger>
            <SelectContent>
              {packages.map(pkg => (
                <SelectItem key={pkg.id} value={pkg.id}>
                  {pkg.name} · {formatPriceFromCents(pkg.price)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Voltar
          </Button>
          <Button
            disabled={!customerId || !packageId || sell.isPending}
            onClick={() => sell.mutate()}
          >
            Vender
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
