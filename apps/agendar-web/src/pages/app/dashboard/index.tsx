import { createFileRoute } from "@tanstack/react-router"
import { endOfMonth, format, startOfMonth } from "date-fns"
import { useQueryState } from "nuqs"
import { AppointmentsCountCard } from "@/components/appointments-count-card"
import { AverageTicketCard } from "@/components/average-ticket-card"
import { DailyRevenueChart } from "@/components/daily-revenue-chart"
import { EmployeeCommissionChart } from "@/components/employee-commission-chart"
import { EmployeeRevenueChart } from "@/components/employee-revenue-chart"
import { ExpensesReport } from "@/components/expenses-report"
import { FinancialReportCard } from "@/components/financial-report-card"
import { MonthlyServicesChart } from "@/components/monthly-services-chart"
import { MostBookedServicesChart } from "@/components/most-booked-services-chart"
import { NetRevenueCard } from "@/components/net-revenue-card"
import { OnlinePaymentsReport } from "@/components/online-payments-report"
import { ProductSalesReport } from "@/components/product-sales-report"
import { ServicesByEmployeeChart } from "@/components/services-by-employee-chart"
import { TopPaymentMethodsChart } from "@/components/top-payment-methods-chart"
import { TopServicesChart } from "@/components/top-services-chart"
import { TotalRevenueCard } from "@/components/total-revenue-card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useAuth } from "@/hooks/use-auth"
import { parseAsLocalDate } from "@/lib/parse-local-date"
import { requireArea } from "@/lib/route-guards"
import { DashboardFilters } from "./-components/dashboard-filters"

export const Route = createFileRoute("/app/dashboard/")({
  beforeLoad: requireArea("relatorios"),
  component: Dashboard,
})

const getCurrentMonthStart = () => startOfMonth(new Date())
const getCurrentMonthEnd = () => endOfMonth(new Date())

function Dashboard() {
  // Despesas e lucro mostram salários: só o dono vê, mesmo que o
  // profissional tenha acesso aos relatórios.
  const { role } = useAuth()
  const isOwner = role === "partner"

  const [tab, setTab] = useQueryState("tab", { defaultValue: "overview" })

  const [startDate] = useQueryState(
    "startDate",
    parseAsLocalDate.withDefault(getCurrentMonthStart())
  )

  const [endDate] = useQueryState(
    "endDate",
    parseAsLocalDate.withDefault(getCurrentMonthEnd())
  )

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6">
      <div>
        <h1 className="text-xl md:text-2xl font-bold">Desempenho da loja</h1>
        <p className="text-sm md:text-base text-muted-foreground">
          Visão geral das suas métricas de negócio
        </p>
      </div>

      <DashboardFilters />

      <Tabs
        value={tab}
        onValueChange={setTab}
        className="space-y-4 md:space-y-6"
      >
        <TabsList className="h-auto w-full flex-wrap md:h-9 md:w-fit">
          <TabsTrigger
            value="overview"
            className="px-2 py-1.5 text-xs md:px-3 md:py-1 md:text-sm"
          >
            Visão Geral
          </TabsTrigger>
          <TabsTrigger
            value="employees"
            className="px-2 py-1.5 text-xs md:px-3 md:py-1 md:text-sm"
          >
            Profissionais
          </TabsTrigger>
          <TabsTrigger
            value="services"
            className="px-2 py-1.5 text-xs md:px-3 md:py-1 md:text-sm"
          >
            Serviços
          </TabsTrigger>
          <TabsTrigger
            value="products"
            className="px-2 py-1.5 text-xs md:px-3 md:py-1 md:text-sm"
          >
            Produtos
          </TabsTrigger>
          {isOwner && (
            <TabsTrigger
              value="expenses"
              className="px-2 py-1.5 text-xs md:px-3 md:py-1 md:text-sm"
            >
              Despesas
            </TabsTrigger>
          )}
          {isOwner && (
            <TabsTrigger
              value="online"
              className="px-2 py-1.5 text-xs md:px-3 md:py-1 md:text-sm"
            >
              Pagamentos online
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="overview" className="space-y-4 md:space-y-6">
          <div className="grid gap-4 md:gap-6 md:grid-cols-2 lg:grid-cols-4">
            <TotalRevenueCard
              params={{
                startDate: format(startDate, "yyyy-MM-dd"),
                endDate: format(endDate, "yyyy-MM-dd"),
              }}
            />
            <NetRevenueCard
              params={{
                startDate: format(startDate, "yyyy-MM-dd"),
                endDate: format(endDate, "yyyy-MM-dd"),
              }}
            />
            <AverageTicketCard
              params={{
                startDate: format(startDate, "yyyy-MM-dd"),
                endDate: format(endDate, "yyyy-MM-dd"),
              }}
            />
            <AppointmentsCountCard
              params={{
                startDate: format(startDate, "yyyy-MM-dd"),
                endDate: format(endDate, "yyyy-MM-dd"),
              }}
            />
          </div>

          {isOwner && (
            <FinancialReportCard
              params={{
                startDate: format(startDate, "yyyy-MM-dd"),
                endDate: format(endDate, "yyyy-MM-dd"),
              }}
            />
          )}

          <DailyRevenueChart
            params={{
              startDate: format(startDate, "yyyy-MM-dd"),
              endDate: format(endDate, "yyyy-MM-dd"),
            }}
          />

          <div className="grid gap-4 md:gap-6 md:grid-cols-3">
            <TopPaymentMethodsChart
              params={{
                startDate: format(startDate, "yyyy-MM-dd"),
                endDate: format(endDate, "yyyy-MM-dd"),
              }}
            />
            <TopServicesChart
              params={{
                startDate: format(startDate, "yyyy-MM-dd"),
                endDate: format(endDate, "yyyy-MM-dd"),
              }}
            />
            <MostBookedServicesChart
              params={{
                startDate: format(startDate, "yyyy-MM-dd"),
                endDate: format(endDate, "yyyy-MM-dd"),
              }}
            />
          </div>
        </TabsContent>

        <TabsContent value="employees" className="space-y-4 md:space-y-6">
          <div className="grid gap-4 md:gap-6 md:grid-cols-2">
            <EmployeeRevenueChart
              params={{
                startDate: format(startDate, "yyyy-MM-dd"),
                endDate: format(endDate, "yyyy-MM-dd"),
              }}
            />

            <EmployeeCommissionChart
              params={{
                startDate: format(startDate, "yyyy-MM-dd"),
                endDate: format(endDate, "yyyy-MM-dd"),
              }}
            />
          </div>

          <ServicesByEmployeeChart
            params={{
              startDate: format(startDate, "yyyy-MM-dd"),
              endDate: format(endDate, "yyyy-MM-dd"),
            }}
          />
        </TabsContent>

        <TabsContent value="services" className="space-y-4 md:space-y-6">
          <MonthlyServicesChart />
        </TabsContent>
        <TabsContent value="products">
          <ProductSalesReport
            params={{
              startDate: format(startDate, "yyyy-MM-dd"),
              endDate: format(endDate, "yyyy-MM-dd"),
            }}
          />
        </TabsContent>
        {isOwner && (
          <TabsContent value="expenses">
            <ExpensesReport
              params={{
                startDate: format(startDate, "yyyy-MM-dd"),
                endDate: format(endDate, "yyyy-MM-dd"),
              }}
            />
          </TabsContent>
        )}
        {isOwner && (
          <TabsContent value="online">
            <OnlinePaymentsReport
              params={{
                startDate: format(startDate, "yyyy-MM-dd"),
                endDate: format(endDate, "yyyy-MM-dd"),
              }}
            />
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}
