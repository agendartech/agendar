import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { format } from "date-fns"
import {
  Loader2,
  Minus,
  Package,
  Plus,
  Search,
  ShoppingBag,
  UserRound,
  X,
} from "lucide-react"
import { useDeferredValue, useState } from "react"
import { toast } from "sonner"
import { AreaGate } from "@/components/area-gate"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { getProductsForSale } from "@/http/products/products"
import {
  type CounterPaymentType,
  getOpenSales,
  payOpenSales,
  removeOpenSale,
  type SaleCustomer,
  searchSaleCustomers,
  sellProducts,
} from "@/http/products/sales"
import { getErrorMessage } from "@/lib/error-message"
import { requireArea } from "@/lib/route-guards"
import { formatPriceFromCents } from "@/lib/utils"

export const Route = createFileRoute("/app/products/sell/")({
  beforeLoad: requireArea("vender_produtos"),
  component: () => (
    <AreaGate areas={["vender_produtos"]}>
      <SellProducts />
    </AreaGate>
  ),
})

const today = () => format(new Date(), "yyyy-MM-dd")

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
}

/**
 * Venda de produtos no balcão: o atendente escolhe o cliente e os produtos e
 * lança na comanda (paga junto com os serviços ao fechar a comanda na
 * agenda) ou recebe na hora.
 */
function SellProducts() {
  const queryClient = useQueryClient()
  const [customer, setCustomer] = useState<SaleCustomer | null>(null)
  const [customerSearch, setCustomerSearch] = useState("")
  const [productSearch, setProductSearch] = useState("")
  const [cart, setCart] = useState<Record<string, number>>({})
  const [paymentType, setPaymentType] = useState<CounterPaymentType>("pix")

  const deferredCustomerSearch = useDeferredValue(customerSearch.trim())
  const { data: customers = [], isFetching: searchingCustomers } = useQuery({
    queryKey: ["sale-customers", deferredCustomerSearch],
    queryFn: () => searchSaleCustomers(deferredCustomerSearch),
    enabled: !customer,
  })

  const { data: catalog = [], isLoading: loadingCatalog } = useQuery({
    queryKey: ["products", "for-sale"],
    queryFn: getProductsForSale,
  })

  const { data: openItems = [] } = useQuery({
    queryKey: ["open-sales", customer?.id],
    queryFn: () => getOpenSales(customer!.id),
    enabled: !!customer,
  })

  const term = normalize(productSearch.trim())
  const visible = catalog.filter(product =>
    normalize(product.name).includes(term)
  )
  const cartLines = Object.entries(cart).flatMap(([productId, quantity]) => {
    const product = catalog.find(item => item.id === productId)
    return product ? [{ product, quantity }] : []
  })
  const cartCents = cartLines.reduce(
    (sum, line) => sum + Number(line.product.price) * line.quantity,
    0
  )
  const openCents = openItems.reduce(
    (sum, item) => sum + Number(item.unitPrice) * item.quantity,
    0
  )

  function changeQuantity(productId: string, delta: number) {
    const stock = catalog.find(item => item.id === productId)?.stock ?? 0
    setCart(current => {
      const quantity = Math.min((current[productId] ?? 0) + delta, stock)
      const { [productId]: _, ...rest } = current
      return quantity > 0 ? { ...rest, [productId]: quantity } : rest
    })
  }

  function refresh() {
    queryClient.invalidateQueries({ queryKey: ["products"] })
    queryClient.invalidateQueries({ queryKey: ["open-sales"] })
  }

  const sell = useMutation({
    mutationFn: (paid: boolean) =>
      sellProducts({
        customerId: customer?.id ?? null,
        items: cartLines.map(line => ({
          productId: line.product.id,
          quantity: line.quantity,
        })),
        paid,
        paymentType,
        date: today(),
      }),
    onSuccess: (_, paid) => {
      toast.success(
        paid
          ? "Venda recebida!"
          : `Lançado na comanda de ${customer?.name ?? "cliente"}`
      )
      setCart({})
      refresh()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  const remove = useMutation({
    mutationFn: removeOpenSale,
    onSuccess: () => {
      toast.success("Produto tirado da comanda e devolvido ao estoque")
      refresh()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  const payTab = useMutation({
    mutationFn: () =>
      payOpenSales({ customerId: customer!.id, paymentType, date: today() }),
    onSuccess: () => {
      toast.success("Comanda de produtos recebida!")
      refresh()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  const busy = sell.isPending || payTab.isPending

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5 p-4 pb-10 md:p-6 lg:grid lg:max-w-none lg:grid-cols-2 lg:grid-rows-[auto_auto_auto_1fr] lg:items-start lg:gap-x-8 lg:gap-y-5 lg:space-y-0">
      <div className="lg:col-span-full">
        <h1 className="text-2xl font-bold text-foreground">Vender produto</h1>
        <p className="text-muted-foreground">
          Escolha o cliente e os produtos, e lance na comanda ou receba na hora
        </p>
      </div>

      {/* Cliente */}
      <section className="space-y-2 lg:col-start-1">
        <h2 className="text-sm font-semibold">1. Cliente</h2>
        {customer ? (
          <Card className="py-3">
            <CardContent className="flex items-center justify-between gap-3 px-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10">
                  <UserRound className="size-5 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-medium">{customer.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {customer.phoneNumber}
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setCustomer(null)
                  setCustomerSearch("")
                }}
              >
                Trocar
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2">
            <div className="relative">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Buscar cliente por nome ou celular"
                value={customerSearch}
                onChange={event => setCustomerSearch(event.target.value)}
              />
            </div>
            <ul className="max-h-56 divide-y overflow-y-auto rounded-md border">
              {searchingCustomers && customers.length === 0 ? (
                <li className="flex justify-center p-3">
                  <Loader2 className="size-4 animate-spin" />
                </li>
              ) : customers.length === 0 ? (
                <li className="p-3 text-sm text-muted-foreground">
                  Nenhum cliente encontrado
                </li>
              ) : (
                customers.map(item => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-3 p-3 text-left text-sm hover:bg-muted"
                      onClick={() => setCustomer(item)}
                    >
                      <span className="truncate font-medium">{item.name}</span>
                      <span className="shrink-0 text-muted-foreground">
                        {item.phoneNumber}
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
            <p className="text-xs text-muted-foreground">
              Sem cliente, a venda só pode ser recebida na hora.
            </p>
          </div>
        )}
      </section>

      {/* Comanda em aberto */}
      {customer && openItems.length > 0 && (
        <section className="space-y-2 lg:col-start-1">
          <h2 className="text-sm font-semibold">
            Já na comanda de {customer.name}
          </h2>
          <ul className="divide-y rounded-md border text-sm">
            {openItems.map(item => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 p-3"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <ProductThumb image={item.image} />
                  <span className="truncate">
                    {item.quantity}× {item.productName}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="font-medium">
                    {formatPriceFromCents(
                      String(Number(item.unitPrice) * item.quantity)
                    )}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    aria-label={`Tirar ${item.productName} da comanda`}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(item.id)}
                  >
                    <X className="size-4" />
                  </Button>
                </div>
              </li>
            ))}
            <li className="flex items-center justify-between p-3 font-semibold">
              <span>Em aberto</span>
              <span>{formatPriceFromCents(String(openCents))}</span>
            </li>
          </ul>
          <p className="text-xs text-muted-foreground">
            Esses produtos são cobrados quando a comanda fechar na agenda. Se o
            cliente não tem serviço hoje, receba aqui embaixo.
          </p>
        </section>
      )}

      {/* Produtos: no computador, coluna da direita. */}
      <section className="space-y-2 lg:col-start-2 lg:row-span-3 lg:row-start-2">
        <h2 className="text-sm font-semibold">2. Produtos</h2>
        <div className="relative">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Buscar produto"
            value={productSearch}
            onChange={event => setProductSearch(event.target.value)}
          />
        </div>
        <ul className="divide-y rounded-md border">
          {loadingCatalog ? (
            <li className="flex justify-center p-4">
              <Loader2 className="size-5 animate-spin" />
            </li>
          ) : visible.length === 0 ? (
            <li className="p-4 text-sm text-muted-foreground">
              {catalog.length === 0
                ? "Nenhum produto ativo cadastrado"
                : "Nenhum produto encontrado"}
            </li>
          ) : (
            visible.map(product => {
              const quantity = cart[product.id] ?? 0
              const soldOut = product.stock === 0
              return (
                <li
                  key={product.id}
                  className="flex items-center justify-between gap-3 p-3 text-sm"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <ProductThumb image={product.image} large />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{product.name}</p>
                      <p className="text-muted-foreground">
                        {formatPriceFromCents(product.price)} ·{" "}
                        {soldOut
                          ? "sem estoque"
                          : `${product.stock} em estoque`}
                      </p>
                    </div>
                  </div>
                  {quantity === 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={soldOut}
                      onClick={() => changeQuantity(product.id, 1)}
                    >
                      <Plus className="size-4" /> Adicionar
                    </Button>
                  ) : (
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-8"
                        aria-label="Diminuir quantidade"
                        onClick={() => changeQuantity(product.id, -1)}
                      >
                        <Minus className="size-3.5" />
                      </Button>
                      <span className="w-6 text-center font-medium">
                        {quantity}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-8"
                        aria-label="Aumentar quantidade"
                        disabled={quantity >= product.stock}
                        onClick={() => changeQuantity(product.id, 1)}
                      >
                        <Plus className="size-3.5" />
                      </Button>
                    </div>
                  )}
                </li>
              )
            })
          )}
        </ul>
      </section>

      {/* Fechamento */}
      <section className="space-y-3 rounded-lg border bg-muted/30 p-4 lg:col-start-1">
        <div className="flex items-center justify-between font-semibold">
          <span className="flex items-center gap-2">
            <ShoppingBag className="size-4" />
            {cartLines.length === 0
              ? "Nenhum produto escolhido"
              : `${cartLines.reduce((sum, l) => sum + l.quantity, 0)} ${
                  cartLines.length === 1 && cartLines[0].quantity === 1
                    ? "item"
                    : "itens"
                }`}
          </span>
          <span>{formatPriceFromCents(String(cartCents))}</span>
        </div>

        <div className="space-y-1">
          <p className="text-sm font-medium">Forma de pagamento</p>
          <Select
            value={paymentType}
            onValueChange={value => setPaymentType(value as CounterPaymentType)}
          >
            <SelectTrigger className="w-full bg-background">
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

        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            className="bg-background"
            disabled={!customer || cartLines.length === 0 || busy}
            onClick={() => sell.mutate(false)}
          >
            Lançar na comanda
          </Button>
          <Button
            type="button"
            disabled={cartLines.length === 0 || busy}
            onClick={() => sell.mutate(true)}
          >
            {sell.isPending && <Loader2 className="size-4 animate-spin" />}
            Receber agora
          </Button>
        </div>
        {customer && openItems.length > 0 && (
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            disabled={busy}
            onClick={() => payTab.mutate()}
          >
            {payTab.isPending && <Loader2 className="size-4 animate-spin" />}
            Receber comanda em aberto ({formatPriceFromCents(String(openCents))}
            )
          </Button>
        )}
      </section>
    </div>
  )
}

function ProductThumb({
  image,
  large = false,
}: {
  image: string | null
  large?: boolean
}) {
  const size = large ? "size-10" : "size-7"
  return image ? (
    <img
      src={image}
      alt=""
      className={`${size} shrink-0 rounded-md border object-cover`}
    />
  ) : (
    <div
      className={`${size} flex shrink-0 items-center justify-center rounded-md bg-primary/10`}
    >
      <Package className="size-4 text-primary" />
    </div>
  )
}
