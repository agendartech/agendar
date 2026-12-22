import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { ChevronLeft } from "lucide-react"
import { useQueryState } from "nuqs"
import { EmployeePermissionsForm } from "@/components/employee-permissions-field"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { getEmployee } from "@/http/employees/get-employee"
import { getServices } from "@/http/services/get-services"
import { requirePartner } from "@/lib/route-guards"
import { EmployeeBlocks } from "./-components/blocks"
import { UpdateEmployeeForm } from "./-components/update-employee-form"
import { UpdateEmployeeServices } from "./-components/update-employee-service"

export const Route = createFileRoute("/app/employees/$employeeId/")({
  beforeLoad: requirePartner,
  component: Employee,
})

function Employee() {
  const { employeeId } = Route.useParams()

  const navigate = useNavigate()
  const [tab, setTab] = useQueryState("tab", {
    defaultValue: "geral",
  })
  // Fluxo de cadastro: depois de criar o profissional, passa por
  // Serviços e em seguida Permissões.
  const [cadastro] = useQueryState("cadastro")
  const isOnboarding = cadastro === "1"

  function goToPermissions() {
    setTab("permissions")
    window.scrollTo({ top: 0 })
  }

  function finishOnboarding() {
    navigate({ to: "/app/employees" })
  }

  const { data, isLoading } = useQuery({
    queryKey: ["employee", employeeId],
    queryFn: () => getEmployee(employeeId),
  })

  const { data: services } = useQuery({
    queryKey: ["services"],
    queryFn: getServices,
  })

  if (!data || isLoading) {
    return null
  }

  if (!data) {
    return null
  }

  return (
    <div className="p-6">
      <Tabs
        value={tab || "geral"}
        onValueChange={value => {
          setTab(value)
        }}
        className="w-full"
      >
        <div className="flex flex-col md:flex-row gap-4 md:items-center w-full">
          <Button size="icon" variant="outline" asChild>
            <Link to="/app/employees">
              <ChevronLeft />
            </Link>
          </Button>
          <TabsList className="grid grid-cols-4 w-full md:w-auto">
            <TabsTrigger value="geral">Geral</TabsTrigger>
            <TabsTrigger value="services">Serviços</TabsTrigger>
            <TabsTrigger value="blocks">Bloqueios</TabsTrigger>
            <TabsTrigger value="permissions">Permissões</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="geral">
          <div className="my-4">
            <h1 className="text-2xl font-bold text-foreground">
              Atualizar profissional
            </h1>
            <p className="text-muted-foreground">
              Atualize o profissional {data.name}
            </p>
          </div>

          <UpdateEmployeeForm employee={data} />
        </TabsContent>

        <TabsContent value="services">
          <div className="my-4">
            <h1 className="text-2xl font-bold text-foreground">
              Atualizar serviços do profissional
            </h1>
            <p className="text-muted-foreground">
              Atualize os serviços que o profissional {data.name} realiza
            </p>
          </div>

          {isOnboarding && (
            <OnboardingStep
              step={2}
              text="Adicione os serviços que este profissional realiza e salve para seguir para as permissões."
              onSkip={goToPermissions}
            />
          )}

          <UpdateEmployeeServices
            employeeId={employeeId}
            employeeServices={data.services}
            services={services ?? []}
            onSaved={isOnboarding ? goToPermissions : undefined}
            submitLabel={
              isOnboarding ? "Salvar e ir para permissões" : undefined
            }
          />
        </TabsContent>

        <TabsContent value="blocks">
          <div className="my-4">
            <h1 className="text-2xl font-bold text-foreground">
              Atualizar os bloqueios do profissional
            </h1>
            <p className="text-muted-foreground">
              Atualize os bloqueios do profissional {data.name}
            </p>
          </div>

          <EmployeeBlocks employeeId={employeeId} />
        </TabsContent>

        <TabsContent value="permissions">
          <div className="my-4">
            <h1 className="text-2xl font-bold text-foreground">
              Permissões do profissional
            </h1>
            <p className="text-muted-foreground">
              Escolha o que {data.name} pode acessar no painel
            </p>
          </div>

          {isOnboarding && (
            <OnboardingStep
              step={3}
              text="Por último, escolha o que o profissional pode acessar."
              onSkip={finishOnboarding}
            />
          )}

          <EmployeePermissionsForm
            key={data.id}
            employeeId={employeeId}
            permissions={data.permissions ?? []}
            onSaved={isOnboarding ? finishOnboarding : undefined}
            submitLabel={isOnboarding ? "Salvar e concluir" : undefined}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function OnboardingStep({
  step,
  text,
  onSkip,
}: {
  step: number
  text: string
  onSkip: () => void
}) {
  return (
    <div className="mb-4 flex max-w-xl flex-col gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
      <p>
        <span className="font-semibold">Passo {step} de 3.</span> {text}
      </p>
      <Button variant="ghost" size="sm" className="shrink-0" onClick={onSkip}>
        Pular
      </Button>
    </div>
  )
}
