import { PieChartCard } from "@/components/pie-chart-card"
import { useTopPaymentMethods } from "@/hooks/use-top-payment-methods"
import type { GetTopPaymentMethodsParams } from "@/http/reports/get-top-payment-methods"

const methodLabels: Record<string, string> = {
  pix: "PIX",
  credit_card: "Cartão de Crédito",
  debit_card: "Cartão de Débito",
  cash: "Dinheiro",
  package: "Pacote",
  loyalty: "Fidelidade",
  subscription: "Assinatura",
  other: "Outro",
}

export function TopPaymentMethodsChart({
  params,
}: {
  params: GetTopPaymentMethodsParams
}) {
  const { data, isLoading, isError } = useTopPaymentMethods(params)

  return (
    <PieChartCard
      title="Formas de Pagamento"
      data={(data?.items ?? []).map(item => ({
        label: methodLabels[item.method] ?? item.method,
        value: item.usage,
      }))}
      isLoading={isLoading}
      isError={isError}
    />
  )
}
