import { useMemo } from "react"
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { useDailyRevenue } from "@/hooks/use-daily-revenue"
import type { GetDailyRevenueParams } from "@/http/reports/get-daily-revenue"
import { formatPriceFromCents } from "@/lib/utils"

interface TotalRevenueCardProps {
  params: GetDailyRevenueParams
}

export function TotalRevenueCard({ params }: TotalRevenueCardProps) {
  const { data, isLoading, isError } = useDailyRevenue(params)

  const { totalInCents, servicesInCents, productsInCents, clubInCents } =
    useMemo(() => {
      const items = data?.items ?? []
      return items.reduce(
        (acc, curr) => ({
          totalInCents: acc.totalInCents + curr.value,
          servicesInCents: acc.servicesInCents + (curr.services ?? curr.value),
          productsInCents: acc.productsInCents + (curr.products ?? 0),
          clubInCents: acc.clubInCents + (curr.subscriptions ?? 0),
        }),
        {
          totalInCents: 0,
          servicesInCents: 0,
          productsInCents: 0,
          clubInCents: 0,
        }
      )
    }, [data])

  if (isLoading) {
    return (
      <Card className="@container/card">
        <CardHeader>
          <CardDescription>Receita Total</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            Carregando...
          </CardTitle>
        </CardHeader>
      </Card>
    )
  }

  if (isError || !data) {
    return (
      <Card className="@container/card">
        <CardHeader>
          <CardDescription>Receita Total</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            Erro
          </CardTitle>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1.5 text-sm">
          <div className="text-muted-foreground">
            Não foi possível carregar os dados
          </div>
        </CardFooter>
      </Card>
    )
  }

  return (
    <Card className="@container/card">
      <CardHeader>
        <CardDescription>Receita Total</CardDescription>
        <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
          {formatPriceFromCents(String(totalInCents))}
        </CardTitle>
      </CardHeader>
      <CardFooter className="flex-col items-start gap-1.5 text-sm">
        <div className="text-muted-foreground">
          Serviços {formatPriceFromCents(String(servicesInCents))} · Produtos{" "}
          {formatPriceFromCents(String(productsInCents))}
          {clubInCents > 0 &&
            ` · Assinaturas e pacotes ${formatPriceFromCents(String(clubInCents))}`}
        </div>
      </CardFooter>
    </Card>
  )
}
