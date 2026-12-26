import { useQuery } from "@tanstack/react-query"
import { parseISO } from "date-fns"
import { useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  getAvailability,
  getNextAvailableDay,
} from "@/http/public/get-public-availability"
import { cn, toISODateString } from "@/lib/utils"
import { BookingCalendar } from "./booking-calendar"

/** Com a tela aberta, busca os horários de novo neste intervalo. */
const SLOTS_REFRESH_MS = 30_000

interface CalendarBookingProps {
  selectedDate: Date | undefined
  setSelectedDate: (date: Date | undefined) => void
  selectedTime: string | null
  setSelectedTime: (time: string | null) => void
  employeeId: string | null
  serviceId: string | null
  establishmentId: string | null
  /** No painel: calendário e horários lado a lado no computador. */
  wide?: boolean
}

export function CalendarBooking({
  employeeId,
  establishmentId,
  serviceId,
  selectedDate,
  setSelectedDate,
  selectedTime,
  setSelectedTime,
  wide = false,
}: CalendarBookingProps) {
  // Sem dia escolhido, abre no primeiro com horário livre. Se a busca falhar,
  // a pessoa escolhe o dia no calendário.
  const { data: nextDay, isLoading: isFindingDay } = useQuery({
    queryKey: [
      "public",
      "next-available-day",
      { employeeId, establishmentId, serviceId },
    ],
    queryFn: () =>
      getNextAvailableDay({
        employeeId: employeeId!,
        establishmentId: establishmentId!,
        serviceId: serviceId!,
      }),
    enabled: Boolean(
      !selectedDate && employeeId && establishmentId && serviceId
    ),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })

  useEffect(() => {
    if (nextDay && !selectedDate) setSelectedDate(parseISO(nextDay))
  }, [nextDay, selectedDate, setSelectedDate])

  const { data: rawTimeSlots, isLoading } = useQuery({
    queryKey: [
      "public",
      "time-slots",
      {
        date: selectedDate ? toISODateString(selectedDate) : "",
        employeeId,
        establishmentId,
        serviceId,
      },
    ],
    queryFn: () =>
      getAvailability({
        date: selectedDate ? toISODateString(selectedDate) : "",
        employeeId: employeeId!,
        establishmentId: establishmentId!,
        serviceId: serviceId!,
      }),
    enabled: Boolean(
      selectedDate && employeeId && establishmentId && serviceId
    ),
    // Um cancelamento ou uma reserva em outro aparelho muda a lista: não usar
    // a guardada, senão o horário liberado continua sumido.
    staleTime: 0,
    gcTime: 0,
    refetchInterval: SLOTS_REFRESH_MS,
    refetchOnWindowFocus: true,
  })

  const calendarRef = useRef<HTMLDivElement>(null)
  const slotsRef = useRef<HTMLDivElement>(null)

  // Acabou de escolher o profissional: desce até o calendário.
  useEffect(() => {
    calendarRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [])

  // Escolheu o dia: desce até os horários, só se não estiverem todos à vista.
  const slotsLoaded = !!rawTimeSlots
  useEffect(() => {
    if (!selectedDate || !slotsLoaded) return
    slotsRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
  }, [selectedDate, slotsLoaded])

  const now = new Date()

  const timeSlots = rawTimeSlots
    ?.filter(item => {
      const slotDate = new Date(item)
      return slotDate > now
    })
    .map(item => {
      const date = new Date(item)
      return date.toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })
    })

  return (
    <div ref={calendarRef} className="scroll-mt-4 space-y-4">
      <Card className={cn("w-full max-w-4xl mx-auto", wide && "lg:max-w-none")}>
        <CardContent className="p-0">
          <div className={cn("flex flex-col", wide && "lg:flex-row")}>
            <div className="flex-1 p-4">
              <BookingCalendar
                // Remonta para mostrar o mês do dia encontrado.
                key={nextDay ?? "calendar"}
                selected={selectedDate}
                onSelect={setSelectedDate}
                defaultMonth={nextDay ? parseISO(nextDay) : undefined}
                disabled={date =>
                  date < new Date(new Date().setHours(0, 0, 0, 0))
                }
              />
            </div>

            <div
              ref={slotsRef}
              className={cn(
                "w-full scroll-my-4 border-t",
                wide && "lg:w-1/2 lg:border-t-0 lg:border-l"
              )}
            >
              <div className="p-4">
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                  {(isLoading || (isFindingDay && !selectedDate)) && (
                    <div className="col-span-full text-sm text-muted-foreground text-center">
                      Carregando horários...
                    </div>
                  )}
                  {!isLoading && timeSlots?.length === 0 && (
                    <div className="col-span-full text-sm text-muted-foreground text-center">
                      Nenhum horário disponível
                    </div>
                  )}
                  {!selectedDate && nextDay === null && (
                    <div className="col-span-full text-sm text-muted-foreground text-center">
                      Nenhum horário disponível nos próximos dias
                    </div>
                  )}
                  {timeSlots?.map(time => (
                    <Button
                      key={time}
                      variant={selectedTime === time ? "default" : "outline"}
                      onClick={() => setSelectedTime(time)}
                      className="shadow-none"
                      size="sm"
                    >
                      {time}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
      <div className="text-sm text-center pt-4">
        {selectedDate && selectedTime ? (
          <>
            Seu agendamento será para{" "}
            <span className="font-medium">
              {selectedDate.toLocaleDateString("pt-BR", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </span>{" "}
            às <span className="font-medium">{selectedTime}</span>.
          </>
        ) : (
          "Selecione uma data e horário para seu agendamento."
        )}
      </div>
    </div>
  )
}
