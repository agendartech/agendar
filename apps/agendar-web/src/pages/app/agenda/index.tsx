import { useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { RefreshCw } from "lucide-react"
import { parseAsInteger, parseAsString, useQueryStates } from "nuqs"
import * as React from "react"
import { AreaGate } from "@/components/area-gate"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

import { useAuth } from "@/hooks/use-auth"
import {
  type GetAppointmentsParams,
  getAppointments,
} from "@/http/appointments/get-appointments"
import { getEmployees } from "@/http/employees/get-employees"
import { getServices } from "@/http/services/get-services"
import { canAccess } from "@/lib/employee-permissions"
import { requireArea } from "@/lib/route-guards"
import { AppointmentsEmpty } from "../-components/appointments-empty"
import {
  AppointmentsFilters,
  SHOW_ALL,
} from "../-components/appointments-filters"
import { AppointmentsPagination } from "../-components/appointments-pagination"
import { AppointmentsSkeleton } from "../-components/appointments-skeleton"
import { AppointmentsTable } from "../-components/appointments-table"

const LIVE_REFRESH_MS = 10_000

/** Selo "Ao vivo" com a hora da última atualização. */
function LiveBadge({ updatedAt }: { updatedAt: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600/10 px-2.5 py-1 text-xs font-semibold text-red-600">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-75" />
        <span className="relative inline-flex size-2 rounded-full bg-red-600" />
      </span>
      Ao vivo
      {updatedAt > 0 && (
        <span className="font-normal text-muted-foreground">
          · {new Date(updatedAt).toLocaleTimeString("pt-BR")}
        </span>
      )}
    </span>
  )
}

export const Route = createFileRoute("/app/agenda/")({
  beforeLoad: requireArea("minha_agenda", "agenda", "caixa"),
  component: () => (
    <AreaGate areas={["minha_agenda", "agenda", "caixa"]}>
      <RouteComponent />
    </AreaGate>
  ),
})

function RouteComponent() {
  const queryClient = useQueryClient()
  const { role, employee } = useAuth()
  // Profissional sem "Agenda de todos" nem "Caixa" vê só a própria agenda.
  const isEmployee =
    role === "employee" &&
    !canAccess({ role, employee }, "agenda") &&
    !canAccess({ role, employee }, "caixa")

  const [filters, setFilters] = useQueryStates({
    page: parseAsInteger.withDefault(1),
    perPage: parseAsInteger.withDefault(SHOW_ALL),
    status: parseAsString.withDefault("all"),
    startDate: parseAsString,
    endDate: parseAsString,
    search: parseAsString,
    serviceId: parseAsString,
    employeeId: parseAsString,
  })

  // Force employee filter to logged-in employee's id
  React.useEffect(() => {
    if (isEmployee && employee?.id && filters.employeeId !== employee.id) {
      setFilters({ employeeId: employee.id })
    }
  }, [isEmployee, employee?.id, filters.employeeId])

  const effectiveEmployeeId =
    isEmployee && employee?.id ? employee.id : filters.employeeId

  const queryParams: GetAppointmentsParams = {
    page: filters.page,
    perPage: filters.perPage,
    ...(filters.status !== "all" && {
      status: filters.status as "scheduled" | "completed" | "canceled",
    }),
    ...(filters.startDate && { startDate: filters.startDate }),
    ...(filters.endDate && { endDate: filters.endDate }),
    ...(filters.search && { search: filters.search }),
    ...(filters.serviceId && { serviceId: filters.serviceId }),
    ...(effectiveEmployeeId && { employeeId: effectiveEmployeeId }),
  }

  // Agenda ao vivo: com a tela aberta, busca de novo a cada 10s (e ao voltar
  // para a aba), então agendamentos, check-ins e mudanças aparecem sozinhos.
  const { data, isLoading, refetch, isFetching, dataUpdatedAt } = useQuery({
    queryKey: ["appointments", queryParams],
    queryFn: () => getAppointments(queryParams),
    refetchInterval: LIVE_REFRESH_MS,
    refetchOnWindowFocus: true,
    placeholderData: previous => previous,
  })

  const { data: services } = useQuery({
    queryKey: ["services"],
    queryFn: getServices,
  })

  const { data: employees } = useQuery({
    queryKey: ["employees"],
    queryFn: getEmployees,
    enabled: !isEmployee,
  })

  const totalPages = data ? Math.ceil(data.total / filters.perPage) : 0

  const clearFilters = () => {
    setFilters({
      page: 1,
      status: "all",
      startDate: null,
      endDate: null,
      search: null,
      serviceId: null,
      employeeId: isEmployee && employee?.id ? employee.id : null,
    })
  }

  const handlePageChange = (page: number) => setFilters({ page })

  const handleFiltersChange = (newFilters: any) => {
    setFilters(newFilters)
  }

  const handleInvalidateQueries = () => {
    queryClient.invalidateQueries({
      queryKey: ["appointments", queryParams],
    })
  }

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-bold text-foreground">Agendamentos</h1>
          <LiveBadge updatedAt={dataUpdatedAt} />
        </div>
        <Button
          onClick={() => refetch()}
          disabled={isFetching}
          variant="outline"
          size="sm"
        >
          <RefreshCw
            className={`h-4 w-4 mr-2 ${isFetching ? "animate-spin" : ""}`}
          />
          Atualizar
        </Button>
      </div>

      <AppointmentsFilters
        filters={filters}
        services={services}
        employees={employees}
        onFiltersChange={handleFiltersChange}
        onClearFilters={clearFilters}
        hideEmployeeFilter={isEmployee}
      />

      <Card className="shadow-sm p-0">
        <CardContent className="p-4">
          {isLoading ? (
            <AppointmentsSkeleton />
          ) : !data?.appointments.length ? (
            <AppointmentsEmpty />
          ) : (
            <div className="space-y-4">
              <AppointmentsTable
                appointments={data.appointments}
                onInvalidateQueries={handleInvalidateQueries}
              />

              <AppointmentsPagination
                currentPage={filters.page}
                totalPages={totalPages}
                perPage={filters.perPage}
                total={data.total}
                onPageChange={handlePageChange}
              />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
