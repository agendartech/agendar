import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import {
  ArrowLeft,
  Loader2,
  Minus,
  Package,
  Plus,
  Receipt,
  X,
} from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { MaskInput } from "@/components/ui/mask-input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useAuth } from "@/hooks/use-auth"
import type { PaymentType } from "@/http/appointments/checkin"
import {
  type CloseTabItem,
  type CloseTabProduct,
  closeTab,
} from "@/http/appointments/close-tab"
import {
  type Appointment,
  getAppointments,
} from "@/http/appointments/get-appointments"
import { getClubCoverage } from "@/http/club/club"
import { checkBonus } from "@/http/loyalty/check-bonus"
import { getProductsForSale } from "@/http/products/products"
import { getOpenSales, removeOpenSale } from "@/http/products/sales"
import { canAccess } from "@/lib/employee-permissions"
import { cn, convertUnmaskedToCents, formatPriceFromCents } from "@/lib/utils"
import { CancelDialog } from "./cancel-dialog"

function reaisToCents(reais: string) {
  const value = Number.parseFloat(reais)
  return Number.isNaN(value) ? 0 : Math.round(value * 100)
}

/**
 * Valor de um item da comanda em reais ("50.00"): a agenda devolve
 * servicePrice e o preço do pacote em reais, e é assim que paymentAmount fica
 * gravado. Pacote ainda não pago é cobrado uma vez só, no item que
 * `chargesPackage` aponta; os outros itens do mesmo pacote saem do saldo.
 */
function itemAmount(appointment: Appointment, chargesPackage: boolean) {
  const pkg = appointment.package
  if (pkg?.paid) return "0"
  if (pkg) return chargesPackage ? pkg.price : "0"
  return appointment.service.servicePrice
}

/**
 * Comanda do cliente: junta todos os agendamentos ainda abertos dele no dia,
 * mais os produtos vendidos no salão, e fecha de uma vez, com uma forma de
 * pagamento. Os serviços marcados como prontos já vêm selecionados; os que
 * ficarem de fora continuam em aberto. Os produtos baixam do estoque ao fechar.
 */
export function TabDialog({
  data,
  onSuccess,
  onClose,
}: {
  data: Appointment
  onSuccess: () => void
  /**
   * Com `onClose` a comanda já nasce aberta e sem botão: quem chama controla
   * quando mostrar (na agenda o cartão some da lista se o serviço é excluído).
   */
  onClose?: () => void
}) {
  const { role, employee } = useAuth()
  // O dono libera por profissional; a API confere de novo.
  const canSell = canAccess({ role, employee }, "vender_produtos")
  const canRemoveSale = canSell || canAccess({ role, employee }, "caixa")
  const [open, setOpen] = useState(!!onClose)
  const [paymentType, setPaymentType] = useState<PaymentType>("pix")
  // Dinheiro: quanto o cliente entregou, para mostrar o troco.
  const [received, setReceived] = useState("")
  const [notes, setNotes] = useState("")
  const [cart, setCart] = useState<CloseTabProduct[]>([])
  // Escolha de quem fecha, por agendamento; sem escolha vale o "Pronto".
  const [picked, setPicked] = useState<Record<string, boolean>>({})

  const day = format(new Date(data.startTime), "yyyy-MM-dd")

  const { data: tab, isLoading } = useQuery({
    queryKey: ["tab", data.customer.id, day],
    queryFn: () =>
      getAppointments({
        customerId: data.customer.id,
        startDate: day,
        endDate: day,
        status: "scheduled",
        perPage: 100,
      }),
    enabled: open,
    // O "Pronto" pode ter sido marcado agora, em outro celular.
    staleTime: 0,
  })

  const queryClient = useQueryClient()
  // Produtos lançados antes pela tela "Vender produto": entram no total e
  // são pagos ao fechar a comanda.
  const { data: openSales = [] } = useQuery({
    queryKey: ["open-sales", data.customer.id],
    queryFn: () => getOpenSales(data.customer.id),
    enabled: open,
  })
  const removeSale = useMutation({
    mutationFn: removeOpenSale,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["open-sales"] })
      queryClient.invalidateQueries({ queryKey: ["products"] })
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message ?? "Falha ao tirar o produto")
    },
  })

  const { data: catalog = [] } = useQuery({
    queryKey: ["products", "for-sale"],
    queryFn: getProductsForSale,
    enabled: open && canSell,
  })

  // Assinatura do clube: cobre os serviços (sem pacote) até o limite do mês.
  const { data: club } = useQuery({
    queryKey: ["club-coverage", data.customer.id, day],
    queryFn: () => getClubCoverage({ customerId: data.customer.id, date: day }),
    enabled: open,
  })
  // Assinatura escolhida e ainda não paga: a comanda cobra a 1ª mensalidade
  // (uma vez) e, ao fechar, a assinatura é ativada e cobre os serviços.
  const clubFirst = !club?.coverage && club?.pending ? club.pending : null
  const clubCoverage =
    club?.coverage ??
    (clubFirst && {
      planName: clubFirst.planName,
      paidUntil: "",
      monthlyLimit: clubFirst.monthlyLimit,
      serviceIds: clubFirst.serviceIds,
      usedThisMonth: 0,
      covered: true,
    })
  const [useClub, setUseClub] = useState(true)

  const allItems = tab?.appointments ?? []
  const isPicked = (item: Appointment) =>
    picked[item.id] ?? item.serviceDoneAt !== null
  // Só os selecionados são cobrados e concluídos.
  const items = allItems.filter(isPicked)
  // Pacote escolhido e ainda não pago: cobra o pacote só no primeiro item
  // dele; os outros itens do mesmo pacote saem do saldo.
  const packageChargeIds = new Set<string>()
  const seenPackages = new Set<string>()
  for (const item of items) {
    if (!item.package || item.package.paid) continue
    if (seenPackages.has(item.package.id)) continue
    seenPackages.add(item.package.id)
    packageChargeIds.add(item.id)
  }
  const fromPackageBalance = (item: Appointment) =>
    !!item.package && !packageChargeIds.has(item.id)
  const clubSlots =
    clubCoverage?.covered && useClub
      ? clubCoverage.monthlyLimit === null
        ? Number.POSITIVE_INFINITY
        : clubCoverage.monthlyLimit - clubCoverage.usedThisMonth
      : 0
  const clubItemIds = new Set(
    items
      .filter(
        item =>
          !item.package &&
          (clubCoverage?.serviceIds == null ||
            clubCoverage.serviceIds.includes(item.service.id))
      )
      .slice(0, Number.isFinite(clubSlots) ? clubSlots : undefined)
      .map(item => item.id)
  )
  // Brinde da fidelidade: serviço que é recompensa de um programa em que o
  // cliente já tem os pontos sai grátis (um por brinde disponível).
  const rewardServiceIds = [
    ...new Set(
      items
        .filter(item => !item.package && !clubItemIds.has(item.id))
        .map(item => item.service.id)
    ),
  ]
  const bonuses = useQueries({
    queries: rewardServiceIds.map(serviceId => ({
      queryKey: ["check-bonus", data.customer.id, serviceId],
      queryFn: () => checkBonus({ customerId: data.customer.id, serviceId }),
      enabled: open,
    })),
  })
  const [useLoyalty, setUseLoyalty] = useState(true)
  const loyaltyItemIds = new Set<string>()
  const rewardNames: string[] = []
  rewardServiceIds.forEach((serviceId, index) => {
    const bonus = bonuses[index]?.data
    if (!bonus?.hasBonus || !bonus.requiredPoints) return
    const available = Math.floor(bonus.currentPoints / bonus.requiredPoints)
    const rewarded = items
      .filter(
        item =>
          item.service.id === serviceId &&
          !item.package &&
          !clubItemIds.has(item.id)
      )
      .slice(0, available)
    if (rewarded.length === 0) return
    rewardNames.push(rewarded[0].service.name)
    if (useLoyalty) for (const item of rewarded) loyaltyItemIds.add(item.id)
  })
  const amountOf = (item: Appointment) =>
    clubItemIds.has(item.id) || loyaltyItemIds.has(item.id)
      ? "0"
      : itemAmount(item, packageChargeIds.has(item.id))
  // 1ª mensalidade cobrada na comanda (vai para o caixa como mensalidade).
  const firstClubItemId = clubFirst && useClub ? [...clubItemIds][0] : undefined
  const clubFeeCents = firstClubItemId ? Number(clubFirst?.price ?? 0) : 0
  const cartLines = cart.flatMap(line => {
    const product = catalog.find(it => it.id === line.productId)
    return product ? [{ ...line, product }] : []
  })
  const servicesCents = items.reduce(
    (sum, item) => sum + reaisToCents(amountOf(item)),
    0
  )
  const productsCents = cartLines.reduce(
    (sum, line) => sum + Number(line.product.price) * line.quantity,
    0
  )
  const openSalesCents = openSales.reduce(
    (sum, sale) => sum + Number(sale.unitPrice) * sale.quantity,
    0
  )
  const totalCents =
    servicesCents + productsCents + openSalesCents + clubFeeCents
  const available = catalog.filter(
    product => product.stock > 0 && !cart.some(l => l.productId === product.id)
  )

  function changeQuantity(productId: string, delta: number) {
    setCart(current =>
      current.flatMap(line => {
        if (line.productId !== productId) return [line]
        const stock = catalog.find(it => it.id === productId)?.stock ?? 0
        const quantity = Math.min(line.quantity + delta, stock)
        return quantity > 0 ? [{ ...line, quantity }] : []
      })
    )
  }

  const { mutate, isPending } = useMutation({
    mutationFn: closeTab,
    onSuccess: () => {
      toast.success("Comanda fechada!")
      setCart([])
      changeOpen(false)
      // A comanda pode ser reaberta no mesmo dia com o que ficou de fora.
      queryClient.invalidateQueries({ queryKey: ["club-coverage"] })
      queryClient.invalidateQueries({ queryKey: ["check-bonus"] })
      queryClient.invalidateQueries({ queryKey: ["open-sales"] })
      queryClient.invalidateQueries({ queryKey: ["products"] })
      onSuccess()
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message ?? "Falha ao fechar a comanda")
    },
  })

  function changeOpen(next: boolean) {
    setOpen(next)
    if (next) return
    setPicked({})
    onClose?.()
  }

  function handleClose() {
    const payload: CloseTabItem[] = items.map(item => ({
      appointmentId: item.id,
      // Sessão de pacote já pago (ou de um pacote cobrado em outro item
      // desta comanda) sai do saldo do pacote.
      paymentType: fromPackageBalance(item)
        ? "package"
        : clubItemIds.has(item.id)
          ? "subscription"
          : loyaltyItemIds.has(item.id)
            ? "loyalty"
            : paymentType,
      paymentAmount: amountOf(item),
    }))
    mutate({
      items: payload,
      products: cart,
      productPaymentType: paymentType,
      paymentNote: notes || undefined,
    })
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      {!onClose && (
        <DialogTrigger asChild>
          <Button variant="outline" size="sm">
            <Receipt className="size-4" />
            Comanda
          </Button>
        </DialogTrigger>
      )}
      {/* Mais alta que a tela, a comanda rola por dentro; o topo fica fixo
          para sempre dar para voltar. */}
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto overflow-x-hidden overscroll-contain pt-0 sm:max-w-[520px]"
      >
        <div className="sticky top-0 z-10 -mx-6 flex min-w-0 items-center gap-2 border-b bg-background px-3 py-2">
          <Button
            type="button"
            variant="ghost"
            className="shrink-0 px-2"
            onClick={() => changeOpen(false)}
          >
            <ArrowLeft className="size-5" />
            Voltar
          </Button>
          <DialogTitle className="min-w-0 truncate text-base leading-normal">
            Comanda de {data.customer.name}
          </DialogTitle>
        </div>
        <DialogHeader className="min-w-0">
          <DialogDescription>
            Serviços em aberto em{" "}
            {format(new Date(data.startTime), "dd/MM/yyyy", { locale: ptBR })} e
            produtos vendidos no seu negócio. Só os serviços selecionados são
            cobrados e concluídos; os outros continuam em aberto.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="size-6 animate-spin" />
          </div>
        ) : (
          <div className="min-w-0 space-y-4">
            <ul className="divide-y rounded-md border">
              {allItems.map(item => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 p-3 text-sm"
                >
                  <Checkbox
                    id={`tab-item-${item.id}`}
                    className="size-5"
                    checked={isPicked(item)}
                    onCheckedChange={checked =>
                      setPicked(current => ({
                        ...current,
                        [item.id]: checked === true,
                      }))
                    }
                  />
                  <label
                    htmlFor={`tab-item-${item.id}`}
                    className={cn(
                      "min-w-0 flex-1 cursor-pointer",
                      !isPicked(item) && "opacity-60"
                    )}
                  >
                    <p className="break-words font-medium">
                      {item.service.name}
                    </p>
                    <p className="text-muted-foreground">
                      {format(new Date(item.startTime), "HH:mm")} ·{" "}
                      {item.professional.name}
                      {item.package && ` · 📦 ${item.package.name}`}
                    </p>
                    <p
                      className={cn(
                        "text-xs",
                        item.serviceDoneAt
                          ? "font-medium text-green-700 dark:text-green-500"
                          : "text-muted-foreground"
                      )}
                    >
                      {item.serviceDoneAt
                        ? "✓ Pronto"
                        : "Não marcado como pronto"}
                    </p>
                  </label>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className={cn(
                        "whitespace-nowrap font-medium",
                        !isPicked(item) && "font-normal text-muted-foreground"
                      )}
                    >
                      {!isPicked(item)
                        ? "Fica em aberto"
                        : fromPackageBalance(item)
                          ? "Pacote"
                          : item.id === firstClubItemId && clubFirst
                            ? `1ª mensalidade ${formatPriceFromCents(clubFirst.price)}`
                            : clubItemIds.has(item.id)
                              ? "Assinatura"
                              : loyaltyItemIds.has(item.id)
                                ? "🎁 Brinde"
                                : formatPriceFromCents(
                                    String(reaisToCents(amountOf(item)))
                                  )}
                    </span>
                    {!isPicked(item) && (
                      <CancelDialog
                        data={item}
                        fromTab
                        onSuccess={() => {
                          toast.success("Serviço excluído da comanda.")
                          queryClient.invalidateQueries({ queryKey: ["tab"] })
                          if (allItems.length === 1) changeOpen(false)
                          onSuccess()
                        }}
                      />
                    )}
                  </div>
                </li>
              ))}
              {openSales.map(sale => (
                <li
                  key={sale.id}
                  className="flex items-center justify-between gap-3 p-3 text-sm"
                >
                  <p className="flex min-w-0 flex-1 items-center gap-2 font-medium">
                    {sale.image ? (
                      <img
                        src={sale.image}
                        alt=""
                        className="size-8 shrink-0 rounded-md border object-cover"
                      />
                    ) : (
                      <Package className="size-3.5 shrink-0" />
                    )}
                    <span className="truncate">
                      {sale.quantity}× {sale.productName}
                    </span>
                  </p>
                  <div className="flex items-center gap-1">
                    <span className="whitespace-nowrap font-medium">
                      {formatPriceFromCents(
                        String(Number(sale.unitPrice) * sale.quantity)
                      )}
                    </span>
                    {canRemoveSale && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-6"
                        aria-label={`Tirar ${sale.productName} da comanda`}
                        disabled={removeSale.isPending}
                        onClick={() => removeSale.mutate(sale.id)}
                      >
                        <X className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </li>
              ))}
              {cartLines.map(line => (
                <li
                  key={line.productId}
                  className="flex items-center justify-between gap-3 p-3 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex min-w-0 items-center gap-2 font-medium">
                      {line.product.image ? (
                        <img
                          src={line.product.image}
                          alt=""
                          className="size-8 shrink-0 rounded-md border object-cover"
                        />
                      ) : (
                        <Package className="size-3.5 shrink-0" />
                      )}
                      <span className="truncate">{line.product.name}</span>
                    </p>
                    <div className="mt-1 flex items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-6"
                        aria-label="Diminuir quantidade"
                        onClick={() => changeQuantity(line.productId, -1)}
                      >
                        <Minus className="size-3" />
                      </Button>
                      <span className="w-6 text-center">{line.quantity}</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-6"
                        aria-label="Aumentar quantidade"
                        disabled={line.quantity >= line.product.stock}
                        onClick={() => changeQuantity(line.productId, 1)}
                      >
                        <Plus className="size-3" />
                      </Button>
                      <span className="ml-1 text-muted-foreground">
                        × {formatPriceFromCents(line.product.price)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="whitespace-nowrap font-medium">
                      {formatPriceFromCents(
                        String(Number(line.product.price) * line.quantity)
                      )}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-6"
                      aria-label={`Tirar ${line.product.name} da comanda`}
                      onClick={() =>
                        setCart(current =>
                          current.filter(l => l.productId !== line.productId)
                        )
                      }
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                </li>
              ))}
              <li className="flex items-center justify-between p-3 font-semibold">
                <span>Total</span>
                <span>{formatPriceFromCents(String(totalCents))}</span>
              </li>
            </ul>

            {clubCoverage && (
              <div className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
                <span className="min-w-0">
                  <span className="block font-medium">
                    Usar assinatura · {clubCoverage.planName}
                  </span>
                  <span className="block text-muted-foreground">
                    {clubFirst
                      ? `Cobra a 1ª mensalidade (${formatPriceFromCents(clubFirst.price)}) e ativa a assinatura`
                      : clubCoverage.covered
                        ? clubCoverage.monthlyLimit === null
                          ? "Serviços ilimitados no mês"
                          : `${clubCoverage.usedThisMonth} de ${clubCoverage.monthlyLimit} usados no mês`
                        : "Limite do mês atingido"}
                  </span>
                </span>
                <Switch
                  aria-label="Usar assinatura"
                  checked={useClub && clubCoverage.covered}
                  disabled={!clubCoverage.covered}
                  onCheckedChange={setUseClub}
                />
              </div>
            )}

            {rewardNames.length > 0 && (
              <div className="flex items-center justify-between gap-3 rounded-md border border-green-600/40 bg-green-600/5 p-3 text-sm">
                <span className="min-w-0">
                  <span className="block font-medium">
                    🎁 Usar brinde da fidelidade
                  </span>
                  <span className="block text-muted-foreground">
                    {rewardNames.join(", ")} sai grátis
                  </span>
                </span>
                <Switch
                  aria-label="Usar brinde da fidelidade"
                  checked={useLoyalty}
                  onCheckedChange={setUseLoyalty}
                />
              </div>
            )}

            {canSell && catalog.length > 0 && (
              <Select
                value=""
                onValueChange={productId =>
                  setCart(current => [...current, { productId, quantity: 1 }])
                }
                disabled={available.length === 0}
              >
                <SelectTrigger className="w-full min-w-0">
                  <SelectValue
                    placeholder={
                      available.length === 0
                        ? "Todos os produtos já estão na comanda"
                        : "+ Adicionar produto"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {available.map(product => (
                    <SelectItem key={product.id} value={product.id}>
                      {product.image && (
                        <img
                          src={product.image}
                          alt=""
                          className="size-6 rounded object-cover"
                        />
                      )}
                      {product.name} · {formatPriceFromCents(product.price)} (
                      {product.stock} em estoque)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <div className="space-y-2">
              <p className="text-sm font-medium">Forma de pagamento</p>
              <Select
                value={paymentType}
                onValueChange={value => setPaymentType(value as PaymentType)}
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

            {paymentType === "cash" && totalCents > 0 && (
              <div className="grid grid-cols-2 items-end gap-3">
                <div className="space-y-2">
                  <Label htmlFor="tab-received">Valor recebido</Label>
                  <MaskInput
                    id="tab-received"
                    mask="currency"
                    currency="BRL"
                    locale="pt-BR"
                    inputMode="decimal"
                    placeholder="R$ 0,00"
                    value={received}
                    onValueChange={(_masked, unmasked) => setReceived(unmasked)}
                  />
                </div>
                <p className="pb-2 text-sm">
                  {received &&
                    (Number(convertUnmaskedToCents(received)) >= totalCents ? (
                      <>
                        Troco:{" "}
                        <span className="font-semibold text-green-700">
                          {formatPriceFromCents(
                            String(
                              Number(convertUnmaskedToCents(received)) -
                                totalCents
                            )
                          )}
                        </span>
                      </>
                    ) : (
                      <span className="text-red-600">
                        Faltam{" "}
                        {formatPriceFromCents(
                          String(
                            totalCents -
                              Number(convertUnmaskedToCents(received))
                          )
                        )}
                      </span>
                    ))}
                </p>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-sm font-medium">Anotações</p>
              <Textarea
                value={notes}
                onChange={event => setNotes(event.target.value)}
              />
            </div>
          </div>
        )}

        {!isLoading && allItems.length > 0 && items.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Selecione os serviços que foram feitos para fechar a comanda.
          </p>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => changeOpen(false)}
          >
            Voltar
          </Button>
          <Button
            onClick={handleClose}
            disabled={isPending || isLoading || items.length === 0}
          >
            {isPending && <Loader2 className="size-4 animate-spin" />}
            Fechar comanda
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
