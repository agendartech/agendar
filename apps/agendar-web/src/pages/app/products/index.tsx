import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { Package, Search, ShoppingBag } from "lucide-react"
import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { useAuth } from "@/hooks/use-auth"
import { getProducts } from "@/http/products/products"
import { canAccess } from "@/lib/employee-permissions"
import { requireArea } from "@/lib/route-guards"
import { formatPriceFromCents } from "@/lib/utils"

export const Route = createFileRoute("/app/products/")({
  beforeLoad: requireArea("produtos"),
  component: Products,
})

const LOW_STOCK = 3

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
}

function Products() {
  const navigate = useNavigate()
  const auth = useAuth()
  const [search, setSearch] = useState("")
  const { data, isLoading } = useQuery({
    queryKey: ["products"],
    queryFn: getProducts,
  })

  const term = normalize(search.trim())
  const visible = (data ?? []).filter(product =>
    normalize(product.name).includes(term)
  )

  const stockValueCents = (data ?? []).reduce(
    (sum, product) => sum + Number(product.cost) * product.stock,
    0
  )

  return (
    <div className="p-6">
      <div className="mb-6 flex flex-row justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Produtos</h1>
          <p className="text-muted-foreground">
            Produtos que o seu negócio vende, com estoque e custo
          </p>
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
          <Button asChild>
            <Link to="/app/products/new">Adicionar</Link>
          </Button>
          {canAccess(auth, "vender_produtos") && (
            <Button asChild variant="outline">
              <Link to="/app/products/sell">
                <ShoppingBag className="size-4" /> Vender
              </Link>
            </Button>
          )}
        </div>
      </div>

      {data && data.length > 0 && (
        <div className="relative mb-4">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Buscar produto"
            value={search}
            onChange={event => setSearch(event.target.value)}
          />
        </div>
      )}

      {data && data.length > 0 && (
        <p className="mb-4 text-sm text-muted-foreground">
          {data.length} {data.length === 1 ? "produto" : "produtos"} · estoque
          vale {formatPriceFromCents(String(stockValueCents))} a preço de custo
        </p>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i} className="h-36 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visible.map(product => {
            const profit = Number(product.price) - Number(product.cost)
            return (
              <Card
                key={product.id}
                className="cursor-pointer transition-shadow hover:shadow-md"
                onClick={() =>
                  navigate({
                    to: "/app/products/$productId",
                    params: { productId: product.id },
                  })
                }
              >
                <CardContent className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      {product.image ? (
                        <img
                          src={product.image}
                          alt={product.name}
                          className="size-12 shrink-0 rounded-xl border object-cover"
                        />
                      ) : (
                        <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                          <Package className="size-5 text-primary" />
                        </div>
                      )}
                      <h3 className="truncate font-semibold">{product.name}</h3>
                    </div>
                    {!product.active ? (
                      <Badge variant="secondary">Inativo</Badge>
                    ) : product.stock === 0 ? (
                      <Badge variant="destructive">Sem estoque</Badge>
                    ) : product.stock <= LOW_STOCK ? (
                      <Badge className="bg-amber-500">Estoque baixo</Badge>
                    ) : null}
                  </div>

                  <dl className="grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Venda</dt>
                      <dd className="font-semibold text-green-600">
                        {formatPriceFromCents(product.price)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Custo</dt>
                      <dd className="font-medium">
                        {formatPriceFromCents(product.cost)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Estoque</dt>
                      <dd className="font-medium">{product.stock} un.</dd>
                    </div>
                  </dl>
                  <p className="text-xs text-muted-foreground">
                    Lucro por unidade: {formatPriceFromCents(String(profit))}
                  </p>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {data && data.length > 0 && visible.length === 0 && (
        <p className="py-8 text-center text-muted-foreground">
          Nenhum produto encontrado para "{search.trim()}"
        </p>
      )}

      {data?.length === 0 && (
        <div className="py-12 text-center">
          <Package className="mx-auto mb-4 size-12 text-muted-foreground" />
          <h3 className="mb-2 text-lg font-semibold">
            Nenhum produto cadastrado
          </h3>
          <p className="text-muted-foreground">
            Cadastre os produtos que o seu negócio vende para lançar na comanda
          </p>
        </div>
      )}
    </div>
  )
}
