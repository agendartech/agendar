import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "@tanstack/react-router"
import { format } from "date-fns"
import { Loader2, Minus, Package, Plus, ShoppingBag } from "lucide-react"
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
import {
  addToMyTab,
  getMyProductsTab,
  type PublicProduct,
} from "@/http/public/products"
import { saveCustomer, useSavedCustomer } from "@/lib/customer-session"
import { getErrorMessage } from "@/lib/error-message"
import { maskPhone } from "@/lib/masks"
import { formatPriceFromCents, onlyNumbers } from "@/lib/utils"

type Cart = Record<string, number>

/**
 * Produtos no link público: o cliente escolhe as quantidades e lança na
 * própria comanda, identificado pelo celular. Paga no salão.
 */
export function EstablishmentProductsList({
  products,
}: {
  products: PublicProduct[]
}) {
  const { slug } = useParams({ from: "/$slug" })
  const saved = useSavedCustomer(slug)
  const [cart, setCart] = React.useState<Cart>({})
  const [confirming, setConfirming] = React.useState(false)

  const { data: tab } = useQuery({
    queryKey: ["public", "products-tab", slug, saved?.phone],
    queryFn: () => getMyProductsTab(slug, saved!.phone),
    enabled: !!saved?.phone,
  })

  const change = (product: PublicProduct, delta: number) =>
    setCart(current => {
      const next = Math.min(
        product.stock,
        Math.max(0, (current[product.id] ?? 0) + delta)
      )
      const { [product.id]: _, ...rest } = current
      return next > 0 ? { ...rest, [product.id]: next } : rest
    })

  const chosen = products.filter(product => cart[product.id])
  const count = chosen.reduce((sum, p) => sum + cart[p.id], 0)
  const total = chosen.reduce((sum, p) => sum + Number(p.price) * cart[p.id], 0)
  const tabTotal = (tab ?? []).reduce(
    (sum, item) => sum + Number(item.unitPrice) * item.quantity,
    0
  )

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div>
        <h3 className="text-lg font-semibold text-foreground">Produtos</h3>
        <p className="text-sm text-muted-foreground">
          Escolha os produtos e adicione à sua comanda. Você paga no
          estabelecimento.
        </p>
      </div>

      {tab && tab.length > 0 && (
        <div className="rounded-xl border border-primary/40 bg-primary/5 p-4 text-sm">
          <p className="mb-2 flex items-center gap-2 font-semibold text-foreground">
            <ShoppingBag className="size-4" /> Na sua comanda
          </p>
          <ul className="space-y-1">
            {tab.map(item => (
              <li key={item.id} className="flex justify-between gap-2">
                <span className="min-w-0 truncate">
                  {item.quantity}x {item.productName}
                </span>
                <span className="shrink-0">
                  {formatPriceFromCents(
                    String(Number(item.unitPrice) * item.quantity)
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 flex justify-between border-t pt-2 font-semibold">
            <span>Total em produtos</span>
            <span>{formatPriceFromCents(String(tabTotal))}</span>
          </p>
        </div>
      )}

      <div className="space-y-3">
        {products.map(product => {
          const quantity = cart[product.id] ?? 0
          return (
            <div
              key={product.id}
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-3"
            >
              {product.image ? (
                <img
                  src={product.image}
                  alt={product.name}
                  className="size-16 shrink-0 rounded-lg object-cover"
                />
              ) : (
                <div className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <Package className="size-7 text-primary" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h4 className="font-medium leading-tight text-card-foreground">
                  {product.name}
                </h4>
                {product.description && (
                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {product.description}
                  </p>
                )}
                <p className="font-semibold text-foreground">
                  {formatPriceFromCents(product.price)}
                </p>
              </div>
              {quantity === 0 ? (
                <Button
                  size="sm"
                  className="shrink-0"
                  onClick={() => change(product, 1)}
                >
                  <Plus className="size-4" /> Adicionar
                </Button>
              ) : (
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    size="icon"
                    variant="outline"
                    className="size-8"
                    aria-label={`Tirar um ${product.name}`}
                    onClick={() => change(product, -1)}
                  >
                    <Minus className="size-4" />
                  </Button>
                  <span className="w-5 text-center font-semibold">
                    {quantity}
                  </span>
                  <Button
                    size="icon"
                    variant="outline"
                    className="size-8"
                    aria-label={`Mais um ${product.name}`}
                    disabled={quantity >= product.stock}
                    onClick={() => change(product, 1)}
                  >
                    <Plus className="size-4" />
                  </Button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {count > 0 && (
        <div className="sticky bottom-4 z-10">
          <Button
            size="lg"
            className="h-12 w-full justify-between shadow-lg"
            onClick={() => setConfirming(true)}
          >
            <span>
              Adicionar à comanda ({count} {count === 1 ? "item" : "itens"})
            </span>
            <span>{formatPriceFromCents(String(total))}</span>
          </Button>
        </div>
      )}

      {confirming && (
        <ConfirmDialog
          slug={slug}
          items={chosen.map(p => ({ product: p, quantity: cart[p.id] }))}
          total={total}
          defaultName={saved?.name ?? ""}
          defaultPhone={saved?.phone ?? ""}
          onClose={() => setConfirming(false)}
          onDone={() => {
            setCart({})
            setConfirming(false)
          }}
        />
      )}
    </div>
  )
}

function ConfirmDialog({
  slug,
  items,
  total,
  defaultName,
  defaultPhone,
  onClose,
  onDone,
}: {
  slug: string
  items: { product: PublicProduct; quantity: number }[]
  total: number
  defaultName: string
  defaultPhone: string
  onClose: () => void
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = React.useState(defaultName)
  const [phone, setPhone] = React.useState(
    defaultPhone ? maskPhone(defaultPhone) : ""
  )
  const digits = onlyNumbers(phone)

  const add = useMutation({
    mutationFn: () =>
      addToMyTab(slug, {
        name: name.trim(),
        phone: digits,
        items: items.map(({ product, quantity }) => ({
          productId: product.id,
          quantity,
        })),
        date: format(new Date(), "yyyy-MM-dd"),
      }),
    onSuccess: () => {
      saveCustomer(slug, { phone: digits, name })
      queryClient.invalidateQueries({ queryKey: ["public", "products-tab"] })
      queryClient.invalidateQueries({ queryKey: ["public", "products", slug] })
      toast.success(
        "Produtos adicionados à sua comanda! Pague no estabelecimento."
      )
      onDone()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adicionar à comanda</DialogTitle>
          <DialogDescription>
            Os produtos ficam separados na sua comanda e você paga no
            estabelecimento.
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-1 text-sm">
          {items.map(({ product, quantity }) => (
            <li key={product.id} className="flex justify-between gap-2">
              <span className="min-w-0 truncate">
                {quantity}x {product.name}
              </span>
              <span className="shrink-0">
                {formatPriceFromCents(String(Number(product.price) * quantity))}
              </span>
            </li>
          ))}
          <li className="flex justify-between border-t pt-1 font-semibold">
            <span>Total</span>
            <span>{formatPriceFromCents(String(total))}</span>
          </li>
        </ul>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="tab-name">Nome (obrigatório)</Label>
            <Input
              id="tab-name"
              value={name}
              onChange={event => setName(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="tab-phone">Celular (obrigatório)</Label>
            <Input
              id="tab-phone"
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
              name.trim().length < 2 || digits.length < 10 || add.isPending
            }
            onClick={() => add.mutate()}
          >
            {add.isPending && <Loader2 className="size-4 animate-spin" />}
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
