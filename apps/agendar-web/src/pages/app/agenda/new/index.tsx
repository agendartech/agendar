import { useQuery } from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { format } from "date-fns"
import { ArrowLeft, Loader2 } from "lucide-react"
import { AreaGate } from "@/components/area-gate"
import { Button } from "@/components/ui/button"
import { useEstablishment } from "@/hooks/use-establishment"
import { getPublicEstablishment } from "@/http/public/get-public-establishment"
import { getPublicServices } from "@/http/public/get-public-services"
import { requireArea } from "@/lib/route-guards"
import { EstablishmentServicesList } from "../../../$slug/-components/establishment-service-list"
import { SchedulingFromService } from "../../../$slug/scheduling/-components/scheduling-from-service"

export const Route = createFileRoute("/app/agenda/new/")({
  beforeLoad: requireArea("minha_agenda", "agenda", "caixa"),
  validateSearch: (search: Record<string, unknown>) => ({
    serviceId:
      typeof search.serviceId === "string" ? search.serviceId : undefined,
  }),
  component: () => (
    <AreaGate areas={["minha_agenda", "agenda", "caixa"]}>
      <RouteComponent />
    </AreaGate>
  ),
})

/**
 * "Incluir na agenda": a equipe marca um horário para o cliente sem sair do
 * painel. Só a lista de serviços do link; depois, os mesmos passos do
 * agendamento, com os dados do cliente sempre em branco.
 */
function RouteComponent() {
  const navigate = useNavigate()
  const { serviceId } = Route.useSearch()
  const { establishment } = useEstablishment()
  const slug = establishment?.slug ?? ""

  const { data: store, isLoading: storeIsLoading } = useQuery({
    queryKey: ["public", "establishment", slug],
    queryFn: () => getPublicEstablishment(slug),
    enabled: !!slug,
  })
  const { data: services, isLoading: servicesIsLoading } = useQuery({
    queryKey: ["public", "services", slug],
    queryFn: () => getPublicServices(slug),
    enabled: !!slug,
  })

  const chooseService = (id?: string) =>
    navigate({ to: "/app/agenda/new", search: { serviceId: id } })
  const openAgenda = (day?: Date) =>
    navigate({
      to: "/app/agenda",
      search: day ? { day: format(day, "yyyy-MM-dd") } : {},
    })

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl pb-8 lg:max-w-none">
      <div className="flex items-center gap-1 border-b bg-card px-2 py-2 lg:px-4">
        <Button
          variant="ghost"
          className="shrink-0 px-2"
          onClick={() => (serviceId ? chooseService() : openAgenda())}
        >
          <ArrowLeft className="size-5" />
          {serviceId ? "Serviços" : "Agenda"}
        </Button>
        <h1 className="min-w-0 truncate text-lg font-bold">
          Incluir na agenda
        </h1>
      </div>

      {!slug || storeIsLoading || servicesIsLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="size-8 animate-spin" />
        </div>
      ) : !store || !services ? (
        <p className="p-8 text-center text-sm text-muted-foreground">
          Não foi possível carregar os serviços. Atualize a página.
        </p>
      ) : serviceId ? (
        <SchedulingFromService
          key={serviceId}
          slug={slug}
          serviceId={serviceId}
          establishment={store}
          staff={{ onDone: openAgenda, onAnother: () => chooseService() }}
        />
      ) : services.length === 0 ? (
        <p className="p-8 text-center text-sm text-muted-foreground">
          Nenhum serviço cadastrado.
        </p>
      ) : (
        <EstablishmentServicesList
          services={services}
          onSelect={service => chooseService(service.id)}
        />
      )}
    </div>
  )
}
