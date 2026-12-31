import { createFileRoute } from "@tanstack/react-router"
import { AreaGate } from "@/components/area-gate"
import { useAuth } from "@/hooks/use-auth"
import { requireArea } from "@/lib/route-guards"
import { EmployeeBlocks } from "../employees/$employeeId/-components/blocks"

export const Route = createFileRoute("/app/my-blocks/")({
  beforeLoad: requireArea("bloquear_horarios"),
  component: () => (
    <AreaGate areas={["bloquear_horarios"]}>
      <MyBlocks />
    </AreaGate>
  ),
})

/** O profissional bloqueia os próprios horários; o dono usa o cadastro dele. */
function MyBlocks() {
  const { employee } = useAuth()
  if (!employee) return null
  return (
    <div className="p-6">
      <div className="mb-4">
        <h1 className="text-2xl font-bold text-foreground">Meus bloqueios</h1>
        <p className="text-muted-foreground">
          Nos horários bloqueados ninguém consegue marcar com você. O que já
          está marcado continua na agenda.
        </p>
      </div>
      <EmployeeBlocks employeeId={employee.id} />
    </div>
  )
}
