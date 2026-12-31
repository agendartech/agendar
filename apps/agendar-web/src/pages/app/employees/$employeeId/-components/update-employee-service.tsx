import { ArrowRight, Loader2, Trash2 } from "lucide-react"
import React from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { MaskInput } from "@/components/ui/mask-input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useSaveEmployeeServices } from "@/hooks/use-employees"
import type { Employee } from "@/lib/validations/employees"
import type { Service } from "@/lib/validations/service"

type EmployeeService = Employee["services"][number]

interface UpdateEmployeeServicesProps {
  employeeServices: EmployeeService[]
  services: Service[]
  employeeId: string
  /** Só no fluxo de cadastro: segue para o próximo passo. */
  onContinue?: () => void
}

/** Comissão vazia vale 0%; fora de 0 a 100 devolve null. */
function parseCommission(value: string) {
  const commission = Number(value || "0")
  if (Number.isNaN(commission) || commission < 0 || commission > 100) {
    toast.error("A comissão deve ficar entre 0% e 100%.")
    return null
  }
  return String(commission)
}

/** Cada alteração é gravada na hora, sem botão de salvar no fim. */
export function UpdateEmployeeServices({
  employeeServices,
  services,
  employeeId,
  onContinue,
}: UpdateEmployeeServicesProps) {
  const [newServiceId, setNewServiceId] = React.useState("")
  const [newCommission, setNewCommission] = React.useState("")
  const [isAdding, setIsAdding] = React.useState(false)

  const saveServices = useSaveEmployeeServices(employeeId)

  const availableServices = services.filter(
    service =>
      service.id === newServiceId ||
      !employeeServices.some(item => item.serviceId === service.id)
  )

  async function handleAddService() {
    const selected = services.find(service => service.id === newServiceId)
    if (!selected) {
      toast.error("Selecione um serviço.")
      return false
    }

    const commission = parseCommission(newCommission)
    if (commission === null) return false

    setIsAdding(true)
    const saved = await saveServices(current => [
      ...current.filter(item => item.serviceId !== selected.id),
      {
        serviceId: selected.id,
        serviceName: selected.name,
        commission,
        active: true,
      },
    ])
    setIsAdding(false)

    if (!saved) return false

    toast.success(`${selected.name} salvo!`)
    setNewServiceId("")
    setNewCommission("")
    return true
  }

  async function handleUpdate(
    service: EmployeeService,
    changes: Partial<Pick<EmployeeService, "commission" | "active">>
  ) {
    const saved = await saveServices(current =>
      current.map(item =>
        item.serviceId === service.serviceId ? { ...item, ...changes } : item
      )
    )
    if (saved) toast.success(`${service.serviceName} atualizado!`)
  }

  async function handleRemove(service: EmployeeService) {
    const saved = await saveServices(current =>
      current.filter(item => item.serviceId !== service.serviceId)
    )
    if (!saved) return

    toast.success(`${service.serviceName} removido.`, {
      action: {
        label: "Desfazer",
        onClick: () => {
          saveServices(current => [
            ...current.filter(item => item.serviceId !== service.serviceId),
            service,
          ])
        },
      },
    })
  }

  // Serviço escolhido e ainda não salvo é gravado antes de seguir.
  async function handleContinue() {
    if (newServiceId && !(await handleAddService())) return
    onContinue?.()
  }

  return (
    <div className="max-w-xl space-y-6 lg:max-w-none">
      <form
        onSubmit={event => {
          event.preventDefault()
          handleAddService()
        }}
        className="grid grid-cols-1 md:grid-cols-[2fr_1fr_auto] gap-4 items-end border p-4 rounded-md"
      >
        <div className="grid gap-2">
          <Label htmlFor="new-service">Serviço</Label>
          <Select
            value={newServiceId}
            onValueChange={setNewServiceId}
            disabled={isAdding || availableServices.length === 0}
          >
            <SelectTrigger id="new-service" className="w-full">
              <SelectValue
                placeholder={
                  services.length > 0 && availableServices.length === 0
                    ? "Todos já foram adicionados"
                    : "Selecione um serviço"
                }
              />
            </SelectTrigger>
            <SelectContent>
              {availableServices.map(service => (
                <SelectItem key={service.id} value={service.id}>
                  {service.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="new-commission">Comissão</Label>
          <MaskInput
            id="new-commission"
            mask="percentage"
            value={newCommission}
            disabled={isAdding}
            onValueChange={(_maskedValue, unmaskedValue) => {
              setNewCommission(unmaskedValue)
            }}
          />
        </div>

        <Button type="submit" disabled={isAdding || !newServiceId}>
          Salvar serviço
          {isAdding && <Loader2 className="animate-spin" />}
        </Button>
      </form>

      {employeeServices.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhum serviço salvo para este profissional.
        </p>
      ) : (
        <ul className="divide-y rounded-md border">
          {employeeServices.map(service => (
            <li
              key={service.serviceId}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"
            >
              <span className="w-full font-medium sm:w-auto sm:flex-1">
                {service.serviceName}
              </span>

              <CommissionInput
                // Remonta quando o valor gravado muda (ou é desfeito).
                key={service.commission}
                label={`Comissão de ${service.serviceName}`}
                commission={service.commission}
                onSave={commission => handleUpdate(service, { commission })}
              />

              <Label>
                <Checkbox
                  checked={service.active}
                  onCheckedChange={checked =>
                    handleUpdate(service, { active: checked === true })
                  }
                />
                Ativo
              </Label>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remover ${service.serviceName}`}
                onClick={() => handleRemove(service)}
                className="ml-auto text-destructive hover:text-destructive sm:ml-0"
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {onContinue && (
        <Button
          type="button"
          onClick={handleContinue}
          disabled={isAdding}
          className="w-full"
        >
          Continuar para permissões
          <ArrowRight />
        </Button>
      )}
    </div>
  )
}

/** Grava ao sair do campo ou com Enter, só quando o valor mudou. */
function CommissionInput({
  label,
  commission,
  onSave,
}: {
  label: string
  commission: string
  onSave: (commission: string) => void
}) {
  const [value, setValue] = React.useState(commission)

  function handleBlur() {
    const next = parseCommission(value)
    if (next === null) {
      setValue(commission)
      return
    }
    if (Number(next) !== Number(commission)) onSave(next)
    else setValue(commission)
  }

  return (
    <MaskInput
      mask="percentage"
      aria-label={label}
      value={value}
      onValueChange={(_maskedValue, unmaskedValue) => setValue(unmaskedValue)}
      onBlur={handleBlur}
      onKeyDown={event => {
        if (event.key === "Enter") event.currentTarget.blur()
      }}
      className="w-24"
    />
  )
}
