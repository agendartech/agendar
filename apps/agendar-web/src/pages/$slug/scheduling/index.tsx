import { createFileRoute } from "@tanstack/react-router"
import { getPublicEstablishment } from "@/http/public/get-public-establishment"
import { SchedulingFromPackage } from "./-components/scheduling-from-package"
import { SchedulingFromProfessional } from "./-components/scheduling-from-professional"
import { SchedulingFromService } from "./-components/scheduling-from-service"

export const Route = createFileRoute("/$slug/scheduling/")({
  component: RouteComponent,
  // Só ao entrar na página. Lembrar o cliente muda o endereço (?cliente=) bem
  // na hora de ir para o Mercado Pago, e no iPhone recarregar a loja nesse
  // momento falhava e mostrava a tela de erro.
  shouldReload: ({ cause }) => cause === "enter",
  loader: async ({ params }) => {
    const slug = params.slug

    const data = await getPublicEstablishment(slug)

    return {
      ...data,
    }
  },
  validateSearch: (search: Record<string, unknown>) => {
    return {
      professionalId:
        typeof search.professionalId === "string"
          ? search.professionalId
          : undefined,
      serviceId:
        typeof search.serviceId === "string" ? search.serviceId : undefined,
      packageId:
        typeof search.packageId === "string" ? search.packageId : undefined,
    }
  },
})

function RouteComponent() {
  const establishment = Route.useLoaderData()

  const { slug } = Route.useParams()
  const { professionalId, serviceId, packageId } = Route.useSearch()

  if (!establishment) return

  return (
    <div>
      {serviceId && (
        <SchedulingFromService
          serviceId={serviceId}
          slug={slug}
          establishment={establishment}
        />
      )}
      {professionalId && (
        <SchedulingFromProfessional
          professionalId={professionalId}
          slug={slug}
          establishment={establishment}
        />
      )}
      {packageId && (
        <SchedulingFromPackage
          packageId={packageId}
          slug={slug}
          establishment={establishment}
        />
      )}
    </div>
  )
}
