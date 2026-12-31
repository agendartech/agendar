import { parseDate } from "@internationalized/date"
import { endOfMonth, parseISO, startOfMonth } from "date-fns"
import { X } from "lucide-react"
import { useQueryState } from "nuqs"
import type { DateValue } from "react-aria-components"
import { DatePicker } from "@/components/date-picker"
import { Button } from "@/components/ui/button"
import { parseAsLocalDate } from "@/lib/parse-local-date"
import { toISODateString } from "@/lib/utils"

const getCurrentMonthStart = () => startOfMonth(new Date())
const getCurrentMonthEnd = () => endOfMonth(new Date())

export function DashboardFilters() {
  const [startDate, setStartDate] = useQueryState(
    "startDate",
    parseAsLocalDate.withDefault(getCurrentMonthStart())
  )

  const [endDate, setEndDate] = useQueryState(
    "endDate",
    parseAsLocalDate.withDefault(getCurrentMonthEnd())
  )

  const handleStartDateChange = (value: DateValue | null) => {
    if (value) {
      setStartDate(parseISO(value.toString()))
    }
  }

  const handleEndDateChange = (value: DateValue | null) => {
    if (value) {
      setEndDate(parseISO(value.toString()))
    }
  }

  const handleClearFilters = () => {
    setStartDate(getCurrentMonthStart())
    setEndDate(getCurrentMonthEnd())
  }

  const startDateValue = startDate
    ? parseDate(toISODateString(startDate))
    : undefined

  const endDateValue = endDate ? parseDate(toISODateString(endDate)) : undefined

  return (
    <div className="flex flex-wrap items-end gap-4">
      <DatePicker
        label="Data inicial"
        value={startDateValue}
        onChange={handleStartDateChange}
      />

      <DatePicker
        label="Data final"
        value={endDateValue}
        onChange={handleEndDateChange}
      />

      <Button variant="outline" size="sm" onClick={handleClearFilters}>
        <X className="h-4 w-4 mr-1" />
        Limpar filtros
      </Button>
    </div>
  )
}
