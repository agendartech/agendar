import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { ChevronLeft } from "lucide-react"
import { useQueryState } from "nuqs"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useAuth } from "@/hooks/use-auth"
import { useEstablishment } from "@/hooks/use-establishment"
import { getEstablishmentAvailability } from "@/http/establishment/get-establishment-availability"
import { requireArea } from "@/lib/route-guards"
import { cn } from "@/lib/utils"
import { CustomerMessages } from "./-components/customer-messages"
import { ImportContacts } from "./-components/import-contacts"
import { OnlinePayments } from "./-components/online-payments"
import { UpdateAvailabilityForm } from "./-components/update-availability-form"
import { UpdateStoreForm } from "./-components/update-store-form"

export const Route = createFileRoute("/app/store/")({
  beforeLoad: requireArea("loja"),
  component: Store,
})

function Store() {
  const [tab, setTab] = useQueryState("tab", {
    defaultValue: "geral",
  })

  // Avisos e a volta do Mercado Pago abrem direto nos pagamentos, que ficam
  // no fim da aba Geral.
  const openPayments = tab === "pagamentos"

  const { establishment, isLoading } = useEstablishment()
  // Dinheiro e conta do Mercado Pago são só do dono.
  const { role } = useAuth()
  const isPartner = role === "partner"

  const { data: availabilities, isLoading: availabilityIsLoading } = useQuery({
    queryKey: ["availabilities"],
    queryFn: getEstablishmentAvailability,
  })

  return (
    <div className="p-6">
      <Tabs
        value={openPayments ? "geral" : tab || "geral"}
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
          <TabsList
            className={cn(
              "grid h-auto w-full md:w-auto [&>button]:h-auto [&>button]:whitespace-normal [&>button]:py-1.5 [&>button]:text-xs [&>button]:leading-tight sm:[&>button]:text-sm",
              isPartner ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"
            )}
          >
            <TabsTrigger value="geral">Geral</TabsTrigger>
            <TabsTrigger value="availability">Funcionamento</TabsTrigger>
            {isPartner && (
              <TabsTrigger value="mensagens">Mensagens</TabsTrigger>
            )}
            <TabsTrigger value="contatos">Importar contatos</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="geral">
          <div className="my-4">
            <h1 className="text-2xl font-bold text-foreground">
              Informações da loja
            </h1>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <div className="text-center">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4" />
                <p className="text-muted-foreground">
                  Carregando dados da loja...
                </p>
              </div>
            </div>
          ) : establishment ? (
            <>
              <UpdateStoreForm establishment={establishment} />
              {isPartner && (
                <section className="mt-8 border-t pt-6">
                  <h2 className="mb-4 text-xl font-bold text-foreground">
                    Pagamentos
                  </h2>
                  <OnlinePayments scrollTo={openPayments} />
                </section>
              )}
            </>
          ) : null}
        </TabsContent>
        <TabsContent value="availability">
          <div className="my-4">
            <h1 className="text-2xl font-bold text-foreground">
              Funcionamento da loja
            </h1>
          </div>

          {availabilityIsLoading ? (
            <div className="flex items-center justify-center py-12">
              <div className="text-center">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4" />
                <p className="text-muted-foreground">
                  Carregando horários de funcionamento...
                </p>
              </div>
            </div>
          ) : (
            <UpdateAvailabilityForm availabilities={availabilities ?? []} />
          )}
        </TabsContent>
        {isPartner && (
          <TabsContent value="mensagens">
            <div className="my-4">
              <h1 className="text-2xl font-bold text-foreground">
                Mensagens ao cliente
              </h1>
            </div>
            {establishment && <CustomerMessages shop={establishment} />}
          </TabsContent>
        )}
        <TabsContent value="contatos">
          <div className="my-4">
            <h1 className="text-2xl font-bold text-foreground">
              Importar contatos
            </h1>
          </div>
          <ImportContacts />
        </TabsContent>
      </Tabs>
    </div>
  )
}
