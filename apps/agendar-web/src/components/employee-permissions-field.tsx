import { Loader2 } from "lucide-react"
import { useState } from "react"
import type { Control, FieldValues, Path } from "react-hook-form"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
} from "@/components/ui/form"
import { useUpdateEmployee } from "@/hooks/use-employees"
import { AREA_LABEL, EMPLOYEE_AREAS } from "@/lib/employee-permissions"
import { getErrorMessage } from "@/lib/error-message"

const BASE_TEXT =
  "Marque o que o profissional pode usar. Minha agenda e Meus relatórios mostram só os dados dele."
const OWNER_ONLY_TEXT =
  "Cadastro de profissionais, permissões, pacotes, fidelidade e o plano continuam só com você."

/** Lista de acessos do profissional, como no PedeAí. */
export function EmployeePermissionsChecklist({
  value,
  onChange,
}: {
  value: string[]
  onChange: (value: string[]) => void
}) {
  const toggle = (area: string, checked: boolean) =>
    onChange(checked ? [...value, area] : value.filter(item => item !== area))
  return (
    <div className="divide-y rounded-md border">
      {EMPLOYEE_AREAS.map(area => (
        <label
          key={area}
          htmlFor={`permission-${area}`}
          className="flex cursor-pointer items-start gap-3 p-3"
        >
          <Checkbox
            id={`permission-${area}`}
            className="mt-0.5"
            checked={value.includes(area)}
            onCheckedChange={checked => toggle(area, checked === true)}
          />
          <span className="min-w-0 text-sm">
            <span className="block font-medium">{AREA_LABEL[area].label}</span>
            <span className="block text-muted-foreground">
              {AREA_LABEL[area].hint}
            </span>
          </span>
        </label>
      ))}
    </div>
  )
}

/** Campo de acessos no cadastro de um profissional novo. */
export function EmployeePermissionsField<T extends FieldValues>({
  control,
}: {
  control: Control<T>
}) {
  return (
    <FormField
      control={control}
      name={"permissions" as Path<T>}
      render={({ field }) => (
        <FormItem>
          <FormLabel>Permissões no painel</FormLabel>
          <FormDescription>{BASE_TEXT}</FormDescription>
          <EmployeePermissionsChecklist
            value={field.value ?? []}
            onChange={field.onChange}
          />
          <FormDescription>{OWNER_ONLY_TEXT}</FormDescription>
        </FormItem>
      )}
    />
  )
}

/** Aba "Permissões" do cadastro do profissional. */
export function EmployeePermissionsForm({
  employeeId,
  permissions,
  onSaved,
  submitLabel = "Salvar permissões",
}: {
  employeeId: string
  permissions: string[]
  /** Chamado depois de salvar (usado no fluxo de cadastro). */
  onSaved?: () => void
  submitLabel?: string
}) {
  const [value, setValue] = useState(permissions)
  const { mutateAsync, isPending } = useUpdateEmployee()

  async function save() {
    try {
      await mutateAsync({ id: employeeId, permissions: value })
      toast.success("Permissões salvas com sucesso!")
      onSaved?.()
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  return (
    <div className="max-w-md space-y-4 lg:max-w-none">
      <p className="text-sm text-muted-foreground">{BASE_TEXT}</p>
      <EmployeePermissionsChecklist value={value} onChange={setValue} />
      <p className="text-sm text-muted-foreground">{OWNER_ONLY_TEXT}</p>
      <Button disabled={isPending} onClick={save}>
        {isPending && <Loader2 className="size-4 animate-spin" />}
        {submitLabel}
      </Button>
    </div>
  )
}
