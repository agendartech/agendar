import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { CalendarClock, MapPin, Phone, Search, Users } from "lucide-react"
import React from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { getCustomers } from "@/http/customers/get-customers"
import { requireArea } from "@/lib/route-guards"
import { formatPriceFromCents, onlyNumbers } from "@/lib/utils"

export const Route = createFileRoute("/app/customers/")({
  beforeLoad: requireArea("clientes"),
  component: Customers,
})

/** (11) 98888-7777 a partir de "11988887777". */
function formatPhone(phone: string) {
  const digits = onlyNumbers(phone).replace(/^55(?=\d{10,11}$)/, "")
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
  }
  return phone
}

function formatDay(day: string) {
  const [year, month, date] = day.split("-")
  return `${date}/${month}/${year}`
}

const stop = (event: React.MouseEvent) => event.stopPropagation()

/**
 * Clientes do salão, no formato do PedeA: total cadastrado, busca por nome
 * ou celular e, em cada cliente, contato, endereço e o resumo de visitas.
 */
function Customers() {
  const navigate = useNavigate()
  const [search, setSearch] = React.useState("")

  const { data, isLoading } = useQuery({
    queryKey: ["customers"],
    queryFn: getCustomers,
  })

  const filtered = React.useMemo(() => {
    if (!data) return []
    const term = search.trim().toLowerCase()
    if (!term) return data
    const digits = onlyNumbers(term)
    return data.filter(
      customer =>
        customer.name?.toLowerCase().includes(term) ||
        (digits.length > 0 &&
          onlyNumbers(customer.phoneNumber).includes(digits))
    )
  }, [data, search])

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Clientes</h1>
          <p className="text-muted-foreground">
            Quem já agendou no seu negócio
          </p>
        </div>
        <Button asChild>
          <Link to="/app/customers/new">Adicionar</Link>
        </Button>
      </div>

      <Card>
        <CardContent className="space-y-1">
          <p className="text-sm text-muted-foreground">
            Total de clientes cadastrados
          </p>
          <p className="text-3xl font-bold tabular-nums">
            {isLoading ? "…" : (data?.length ?? 0)}
          </p>
          <p className="text-sm text-muted-foreground">
            Cada cliente entra na lista no primeiro agendamento pelo seu link ou
            quando você cadastra.
          </p>
        </CardContent>
      </Card>

      <div className="relative md:max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-10"
          placeholder="Nome ou celular"
          aria-label="Buscar cliente por nome ou celular"
          value={search}
          onChange={event => setSearch(event.target.value)}
        />
      </div>

      {isLoading && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i} className="h-32 animate-pulse" />
          ))}
        </div>
      )}

      {data && filtered.length === 0 && (
        <div className="py-12 text-center text-muted-foreground">
          <Users className="mx-auto mb-3 size-10" />
          {search
            ? "Nenhum cliente encontrado."
            : "Ainda não há clientes. Divulgue o link de agendamento!"}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map(customer => {
          const phoneDigits = onlyNumbers(customer.phoneNumber)
          return (
            <Card
              key={customer.id}
              className="cursor-pointer transition-shadow hover:shadow-md"
              onClick={() =>
                navigate({
                  to: "/app/customers/$customerId",
                  params: { customerId: customer.id },
                })
              }
            >
              <CardContent className="space-y-2 text-sm">
                <p className="text-base font-semibold">{customer.name}</p>

                <a
                  href={`tel:+55${phoneDigits.replace(/^55(?=\d{10,11}$)/, "")}`}
                  onClick={stop}
                  className="flex w-fit items-center gap-2 text-primary hover:underline"
                >
                  <Phone className="size-4" />
                  {formatPhone(customer.phoneNumber)}
                </a>

                {customer.address && (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      [customer.address, customer.city, customer.state]
                        .filter(Boolean)
                        .join(", ")
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={stop}
                    className="flex items-start gap-2 text-muted-foreground hover:underline"
                  >
                    <MapPin className="mt-0.5 size-4 shrink-0" />
                    <span>
                      {customer.address}
                      {customer.city && ` · ${customer.city}`}
                      {customer.state && `/${customer.state}`}
                    </span>
                  </a>
                )}

                <div className="flex flex-wrap gap-x-4 gap-y-1 border-t pt-2">
                  <span>
                    {customer.visits}{" "}
                    {customer.visits === 1 ? "atendimento" : "atendimentos"}
                  </span>
                  <span>
                    {formatPriceFromCents(String(customer.spentCents))} no total
                  </span>
                  {customer.lastVisit && (
                    <span className="text-muted-foreground">
                      Último: {formatDay(customer.lastVisit)}
                    </span>
                  )}
                </div>

                {customer.nextAppointment && (
                  <p className="flex items-center gap-2 text-green-700">
                    <CalendarClock className="size-4" />
                    Próximo:{" "}
                    {format(
                      new Date(customer.nextAppointment),
                      "dd/MM 'às' HH:mm",
                      { locale: ptBR }
                    )}
                  </p>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
