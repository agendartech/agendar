import { useState } from "react"
import { EmployeeServicesDialog } from "@/components/employee-services-dialog"
import { HorizontalBarChart } from "@/components/horizontal-bar-chart"
import { useEmployeeRevenue } from "@/hooks/use-employee-revenue"
import type { GetEmployeeCommissionParams } from "@/http/reports/get-employee-revenue"
import { formatPriceFromCents } from "@/lib/utils"

/** Tocar no profissional abre a planilha com os serviços dele. */
export function EmployeeRevenueChart({
  params,
}: {
  params: GetEmployeeCommissionParams
}) {
  const { data, isLoading, isError } = useEmployeeRevenue(params)
  const [selected, setSelected] = useState<{ id: string; name: string } | null>(
    null
  )
  const items = data?.items ?? []

  return (
    <>
      <HorizontalBarChart
        title="Receita por Profissional"
        data={items.map(item => ({
          label: item.employee,
          value: Number(item.revenueInCents),
        }))}
        isLoading={isLoading}
        isError={isError}
        formatValue={value => formatPriceFromCents(String(value))}
        onSelect={index =>
          setSelected({
            id: items[index].employeeId,
            name: items[index].employee,
          })
        }
      />
      {selected && (
        <EmployeeServicesDialog
          employee={selected}
          params={params}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  )
}
