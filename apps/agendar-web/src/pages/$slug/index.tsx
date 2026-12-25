import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import {
  Crown,
  Loader2,
  Package,
  Scissors,
  ShoppingBag,
  TriangleAlert,
  Users,
} from "lucide-react"
import React from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { getPublicClubPlans } from "@/http/public/club"
import { getPublicEstablishment } from "@/http/public/get-public-establishment"
import { getPublicLoyalties } from "@/http/public/get-public-loyalties"
import { getPublicPackages } from "@/http/public/get-public-packages"
import { getPublicProfessionals } from "@/http/public/get-public-professionals"
import { getPublicServices } from "@/http/public/get-public-services"
import { getPublicProducts } from "@/http/public/products"
import { useSavedCustomer } from "@/lib/customer-session"
import { canonicalLink } from "@/lib/seo"
import { cn } from "@/lib/utils"
import { useClubIncluded, usePlanBalance } from "./-components/club-included"
import { EstablishmentClubList } from "./-components/establishment-club-list"
import { EstablishmentFooter } from "./-components/establishment-footer"
import { EstablishmentHeader } from "./-components/establishment-header"
import { EstablishmentHeroBanner } from "./-components/establishment-hero-banner"
import { EstablishmentPackagesList } from "./-components/establishment-package-list"
import { EstablishmentProductsList } from "./-components/establishment-products-list"
import { EstablishmentProfessionalsList } from "./-components/establishment-professionals-list"
import { EstablishmentServicesList } from "./-components/establishment-service-list"
import { EstablishmentSidebar } from "./-components/establishment-sidebar"
import { LocationCard } from "./-components/location-card"
import { PaymentReturn } from "./-components/payment-return"

export const Route = createFileRoute("/$slug/")({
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
  head: ({ loaderData, params }) => {
    return {
      meta: [
        {
          name: "description",
          content:
            loaderData?.about ||
            `Agende seu horário online${loaderData ? ` em ${loaderData.name}` : ""}.`,
        },
        {
          title: loaderData?.name ?? "Agendar",
        },
      ],
      links: [
        {
          rel: "icon",
          href: "/favicon.ico",
        },
        // Sem o "?cliente=", que leva o celular do cliente.
        canonicalLink(`/${params.slug}`),
      ],
    }
  },
})

function RouteComponent() {
  const establishment = Route.useLoaderData()

  const { slug } = Route.useParams()
  const [activeTab, setActiveTab] = React.useState(() => {
    // Aviso de vencimento da assinatura abre direto nela.
    const tab = new URL(window.location.href).searchParams.get("aba")
    return tab === "club" || tab === "packages" ? tab : "services"
  })

  const { data: services, isLoading: servicesIsLoading } = useQuery({
    queryKey: ["public", "services", slug],
    queryFn: () => getPublicServices(slug),
  })

  const { data: professionals, isLoading: professionalsIsLoading } = useQuery({
    queryKey: ["public", "professionals", slug],
    queryFn: () => getPublicProfessionals(slug),
  })

  const { data: packages, isLoading: _packagesIsLoading } = useQuery({
    queryKey: ["public", "packages", slug],
    queryFn: () => getPublicPackages(slug),
  })

  const { data: clubPlans } = useQuery({
    queryKey: ["public", "club", slug],
    queryFn: () => getPublicClubPlans(slug),
  })

  // Com o cliente lembrado no aparelho, vem também o saldo de pontos.
  const savedCustomer = useSavedCustomer(slug)
  const { data: loyalties, isLoading: _loyaltiesIsLoading } = useQuery({
    queryKey: ["public", "loyalties", slug, savedCustomer?.phone ?? ""],
    queryFn: () => getPublicLoyalties(slug, savedCustomer?.phone),
  })

  const isIncludedInClub = useClubIncluded(slug, savedCustomer?.phone)
  const planBalance = usePlanBalance(slug, savedCustomer?.phone)

  const { data: products } = useQuery({
    queryKey: ["public", "products", slug],
    queryFn: () => getPublicProducts(slug),
  })

  const isLoading = professionalsIsLoading || servicesIsLoading

  // "Fazer novo agendamento" volta com #servicos: rola até a lista de
  // serviços para o cliente escolher o próximo.
  React.useEffect(() => {
    if (isLoading || window.location.hash !== "#servicos") return
    setActiveTab("services")
    document
      .getElementById("tabs")
      ?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [isLoading])

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex-1 w-full flex justify-center items-center">
        <Loader2 className="size-16 animate-spin" />
      </div>
    )
  }

  if (!establishment) {
    return (
      <div className="min-h-screen bg-background flex-1 w-full flex justify-center items-center">
        <TriangleAlert className="size-28" />
      </div>
    )
  }

  if (!establishment.active) {
    return (
      <div className="min-h-screen bg-background flex-1 w-full flex justify-center items-center">
        <div className="grid gap-2">
          <TriangleAlert className="size-28" />
          <p>Esta loja está desativada no momento</p>
        </div>
      </div>
    )
  }

  return (
    <div>
      <PaymentReturn slug={slug} onOpenTab={setActiveTab} />
      <div className="fade-in min-h-screen bg-background p-2 sm:px-4 lg:flex lg:flex-col lg:justify-center lg:px-4">
        <div className="max-w-7xl mx-auto w-full">
          <EstablishmentHeader establishment={establishment} slug={slug} />
          <div className="flex flex-col lg:flex-row">
            <div className="flex-1">
              <EstablishmentHeroBanner establishment={establishment} />

              {/* Mobile: Contact cards at the top */}
              <div className="lg:hidden mt-4 space-y-4">
                <LocationCard
                  address={establishment.address}
                  googleMapsLink={establishment.googleMapsLink}
                />
              </div>

              {establishment.about && (
                <Card className="mt-4 gap-2 md:mr-6">
                  <CardHeader>
                    <CardTitle>Sobre nós</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      {establishment.about}
                    </p>
                  </CardContent>
                </Card>
              )}

              {/* Abas na mesma linha, sem rolagem: ícone em cima do nome no
                  celular (como em Meus agendamentos), lado a lado no PC. */}
              <div
                id="tabs"
                className="flex bg-background border-b border-border px-2 sm:px-6"
              >
                {(
                  [
                    services &&
                      services.length > 0 && {
                        key: "services",
                        label: "Serviços",
                        Icon: Scissors,
                      },
                    professionals &&
                      professionals.length > 0 && {
                        key: "professionals",
                        label: "Profissionais",
                        Icon: Users,
                      },
                    packages &&
                      packages.length > 0 && {
                        key: "packages",
                        label: "Pacotes",
                        Icon: Package,
                      },
                    clubPlans &&
                      clubPlans.length > 0 && {
                        key: "club",
                        label: "Assinatura",
                        Icon: Crown,
                      },
                    products &&
                      products.length > 0 && {
                        key: "products",
                        label: "Produtos",
                        Icon: ShoppingBag,
                      },
                  ].filter(Boolean) as {
                    key: typeof activeTab
                    label: string
                    Icon: typeof Scissors
                  }[]
                ).map(({ key, label, Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveTab(key)}
                    className={cn(
                      "flex min-w-0 flex-auto cursor-pointer flex-col items-center gap-1 border-b-2 border-transparent px-0.5 pt-3 pb-2 text-[11px] font-medium leading-tight text-muted-foreground hover:text-foreground sm:flex-none sm:flex-row sm:gap-2 sm:px-3 sm:text-sm",
                      activeTab === key && "border-primary text-foreground"
                    )}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span className="max-w-full truncate">{label}</span>
                  </button>
                ))}
              </div>
              {activeTab === "services" && (
                <EstablishmentServicesList
                  services={services ?? []}
                  loyalties={loyalties ?? []}
                  isIncludedInClub={isIncludedInClub}
                  planBalance={planBalance}
                />
              )}
              {activeTab === "professionals" && (
                <EstablishmentProfessionalsList
                  professionals={professionals ?? []}
                />
              )}
              {activeTab === "packages" && (
                <EstablishmentPackagesList
                  packages={packages ?? []}
                  payment={establishment.payment}
                />
              )}

              {activeTab === "club" && (
                <EstablishmentClubList
                  plans={clubPlans ?? []}
                  payment={establishment.payment}
                />
              )}

              {activeTab === "products" && (
                <EstablishmentProductsList products={products ?? []} />
              )}
            </div>
            <EstablishmentSidebar establishment={establishment} />
          </div>
        </div>
        <EstablishmentFooter />
      </div>
    </div>
  )
}
