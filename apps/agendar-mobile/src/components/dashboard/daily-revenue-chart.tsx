import { format, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"
import { useMemo, useState } from "react"
import { ActivityIndicator, Dimensions, Text, View } from "react-native"
import { BarChart } from "react-native-gifted-charts"
import { useDailyRevenue } from "@/hooks/data/reports/use-daily-revenue"
import { formatPriceFromCents } from "@/utils"

type DailyRevenueChartProps = {
  startDate: string
  endDate: string
}

export function DailyRevenueChart({
  startDate,
  endDate,
}: DailyRevenueChartProps) {
  const { data, isLoading, error } = useDailyRevenue({ startDate, endDate })
  const [selectedBar, setSelectedBar] = useState<{
    value: number
    label: string
  } | null>(null)

  console.log(error)

  const chartData = useMemo(() => {
    if (!data?.items) return []

    // Começa no primeiro dia com receita: a loja nova que abre no fim do mês
    // vê logo a sua barra, sem rolar por dias vazios.
    const firstDay = data.items.findIndex(item => item.value > 0)
    if (firstDay < 0) return []
    const items = data.items.slice(firstDay)

    return items.map(item => ({
      value: item.value / 100,
      // "dd/MM" não cabe na coluna estreita de períodos longos
      label: format(parseISO(item.date), items.length > 15 ? "dd" : "dd/MM", {
        locale: ptBR,
      }),
      frontColor: "#EF4444",
      onPress: () => {
        setSelectedBar({
          value: item.value,
          label: format(parseISO(item.date), "dd/MM", { locale: ptBR }),
        })
      },
    }))
  }, [data])

  const total = data?.items.reduce((sum, item) => sum + item.value, 0) ?? 0

  if (isLoading) {
    return (
      <View className="bg-white rounded-xl p-4 border border-gray-200 items-center justify-center min-h-[300px]">
        <ActivityIndicator size="large" color="#000" />
        <Text className="text-sm text-gray-500 mt-2">Carregando...</Text>
      </View>
    )
  }

  if (!chartData.length) {
    return (
      <View className="bg-white rounded-xl p-4 border border-gray-200">
        <Text className="text-base font-semibold mb-2">Receita Diária</Text>
        <View className="items-center justify-center py-12">
          <Text className="text-sm text-gray-500">Nenhum dado disponível</Text>
        </View>
      </View>
    )
  }

  const screenWidth = Dimensions.get("window").width

  return (
    <View className="bg-white rounded-xl p-4 border border-gray-200">
      <View className="mb-4">
        <Text className="text-base font-semibold text-gray-800">
          Receita Diária
        </Text>
        <Text className="text-2xl font-bold text-black mt-1">
          {formatPriceFromCents(total)}
        </Text>
        {selectedBar && (
          <View className="mt-2 bg-red-50 p-2 rounded-lg border border-red-200">
            <Text className="text-xs text-gray-600">{selectedBar.label}</Text>
            <Text className="text-lg font-bold text-red-600">
              {formatPriceFromCents(selectedBar.value)}
            </Text>
          </View>
        )}
      </View>

      <BarChart
        data={chartData}
        // a lib soma os 35px do eixo Y à largura informada
        width={screenWidth - 64 - 35}
        height={220}
        barWidth={chartData.length > 15 ? 12 : 22}
        spacing={chartData.length > 15 ? 8 : 16}
        noOfSections={4}
        yAxisThickness={0}
        xAxisThickness={1}
        xAxisColor="#E5E7EB"
        yAxisTextStyle={{
          color: "#6B7280",
          fontSize: 10,
        }}
        xAxisLabelTextStyle={{
          color: "#6B7280",
          fontSize: 10,
          textAlign: "center",
        }}
        isAnimated
        animationDuration={500}
        frontColor="#EF4444"
      />
    </View>
  )
}
