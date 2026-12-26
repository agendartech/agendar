import { Text, View } from "react-native"
import { AppButton } from "@/components/button"

export function ConnectionError({ onRetry }: { onRetry: () => void }) {
  return (
    <View className="absolute inset-0 items-center justify-center gap-4 bg-white px-6">
      <Text className="text-2xl font-semibold">Sem conexão</Text>
      <Text className="text-center text-base text-gray-500">
        Não foi possível abrir o Agendar. Confira a internet e tente de novo.
      </Text>
      <AppButton title="Tentar de novo" className="w-full" onPress={onRetry} />
    </View>
  )
}
