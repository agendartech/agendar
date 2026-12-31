import {
  FormControl,
  FormDescription,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { MaskInput } from "@/components/ui/mask-input"

/** Usar dentro do `render` de um FormField. */
export function EmployeeSalaryField({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  return (
    <FormItem>
      <FormLabel>Salário mensal</FormLabel>
      <FormControl>
        <MaskInput
          mask="currency"
          currency="BRL"
          locale="pt-BR"
          inputMode="decimal"
          value={value}
          onValueChange={(_masked, unmasked) => onChange(unmasked)}
        />
      </FormControl>
      <FormDescription>
        Entra sozinho em Despesas a partir deste mês. Deixe vazio se ele ganha
        só comissão.
      </FormDescription>
      <FormMessage />
    </FormItem>
  )
}
