import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { AlertTriangle, Package } from "lucide-react"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  type GetProductSalesParams,
  getProductSales,
} from "@/http/reports/get-product-sales"
import { formatPriceFromCents } from "@/lib/utils"

const money = (cents: number) => formatPriceFromCents(String(cents))

function StatCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string
  value: string
  hint: string
  tone?: "positive" | "negative"
}) {
  return (
    <Card>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle
          className={`text-lg font-semibold tabular-nums md:text-2xl ${
            tone === "positive"
              ? "text-green-600"
              : tone === "negative"
                ? "text-red-600"
                : ""
          }`}
        >
          {value}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        {hint}
      </CardContent>
    </Card>
  )
}

/** Aba "Produtos" dos relatórios: vendas lançadas na comanda no período. */
export function ProductSalesReport({
  params,
}: {
  params: GetProductSalesParams
}) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["reports", "product-sales", params],
    queryFn: () => getProductSales(params),
  })

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Carregando...</p>
  }
  if (isError || !data) {
    return (
      <p className="text-sm text-muted-foreground">
        Não foi possível carregar as vendas de produtos
      </p>
    )
  }

  const margin =
    data.revenue > 0 ? Math.round((data.profit / data.revenue) * 100) : 0

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="grid grid-cols-2 gap-3 md:gap-6 lg:grid-cols-4">
        <StatCard
          label="Faturamento com produtos"
          value={money(data.revenue)}
          hint="Vendas lançadas na comanda"
        />
        <StatCard
          label="Custo dos produtos"
          value={money(data.cost)}
          hint="Custo das unidades vendidas"
        />
        <StatCard
          label="Lucro com produtos"
          value={money(data.profit)}
          hint={`${margin}% do faturamento`}
          tone={data.profit < 0 ? "negative" : "positive"}
        />
        <StatCard
          label="Unidades vendidas"
          value={String(data.unitsSold)}
          hint="No período selecionado"
        />
      </div>

      <div className="grid gap-4 md:grid-cols-3 md:gap-6">
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle>Produtos mais vendidos</CardTitle>
            <CardDescription>Por unidades no período</CardDescription>
          </CardHeader>
          <CardContent>
            {data.topProducts.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Nenhum produto vendido no período
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="pb-2 font-medium">Produto</th>
                    <th className="pb-2 pl-3 text-right font-medium">Qtd.</th>
                    <th className="pb-2 pl-3 text-right font-medium">Vendas</th>
                    <th className="pb-2 pl-3 text-right font-medium">Lucro</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.topProducts.map(product => (
                    <tr key={product.name}>
                      <td className="py-2 pr-2">{product.name}</td>
                      <td className="whitespace-nowrap py-2 pl-3 text-right tabular-nums">
                        {product.quantity}
                      </td>
                      <td className="whitespace-nowrap py-2 pl-3 text-right tabular-nums">
                        {money(product.revenue)}
                      </td>
                      <td
                        className={`whitespace-nowrap py-2 pl-3 text-right tabular-nums ${
                          product.profit < 0 ? "text-red-600" : "text-green-600"
                        }`}
                      >
                        {money(product.profit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-amber-500" />
              Repor estoque
            </CardTitle>
            <CardDescription>Produtos ativos com 3 ou menos</CardDescription>
          </CardHeader>
          <CardContent>
            {data.lowStock.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Estoque em dia
              </p>
            ) : (
              <ul className="divide-y text-sm">
                {data.lowStock.map(product => (
                  <li key={product.id}>
                    <Link
                      to="/app/products/$productId"
                      params={{ productId: product.id }}
                      className="flex items-center justify-between gap-2 py-2 hover:underline"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Package className="size-3.5 shrink-0" />
                        <span className="truncate">{product.name}</span>
                      </span>
                      <span
                        className={
                          product.stock === 0
                            ? "font-medium text-red-600"
                            : "font-medium text-amber-600"
                        }
                      >
                        {product.stock === 0
                          ? "Esgotado"
                          : `${product.stock} un.`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
