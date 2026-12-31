import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { format, parse } from "date-fns"
import { CalendarIcon, Clock2Icon, Loader2 } from "lucide-react"
import { useState } from "react"
import { type Control, useForm } from "react-hook-form"
import { toast } from "sonner"
import type z from "zod"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Textarea } from "@/components/ui/textarea"
import { createEmployeeBlock } from "@/http/employees/create-employee-block"
import { getEstablishmentAvailability } from "@/http/establishment/get-establishment-availability"
import { storeHoursOn } from "@/lib/store-hours"
import { cn, convertLocalDateToUTC } from "@/lib/utils"
import { blockFormSchema } from "@/lib/validations/blocks"

type Inputs = z.infer<typeof blockFormSchema>

function atTime(day: Date, time: string) {
  return parse(time, "HH:mm", day)
}

export function CreateEmployeeBlock({
  employeeId,
  onSuccess,
}: {
  employeeId: string
  onSuccess?: () => void
}) {
  const queryClient = useQueryClient()
  const form = useForm<Inputs>({
    resolver: zodResolver(blockFormSchema),
    defaultValues: { reason: "" },
  })

  const { data: availabilities } = useQuery({
    queryKey: ["availabilities"],
    queryFn: getEstablishmentAvailability,
  })

  const { mutateAsync, isPending } = useMutation({
    mutationFn: createEmployeeBlock,
  })

  // Horário não mexido acompanha o da loja no dia escolhido.
  const startDay = form.watch("startDay") as Date | undefined
  const endDay = form.watch("endDay") ?? startDay
  const startTime =
    form.watch("startTime") ??
    storeHoursOn((startDay ?? new Date()).getDay(), availabilities)?.opensAt ??
    ""
  const endTime =
    form.watch("endTime") ??
    storeHoursOn((endDay ?? new Date()).getDay(), availabilities)?.closesAt ??
    ""

  async function onSubmit(values: Inputs) {
    if (!startTime) {
      form.setError("startTime", { message: "Informe a hora" })
      return
    }
    if (!endTime) {
      form.setError("endTime", { message: "Informe a hora" })
      return
    }
    const startsAt = atTime(values.startDay, startTime)
    const endsAt = atTime(values.endDay ?? values.startDay, endTime)
    if (endsAt <= startsAt) {
      form.setError("endTime", { message: "O fim deve ser depois do início" })
      return
    }

    await mutateAsync({
      employeeId,
      reason: values.reason,
      startsAt: convertLocalDateToUTC(startsAt),
      endsAt: convertLocalDateToUTC(endsAt),
    })
    queryClient.invalidateQueries({
      queryKey: ["employee", employeeId, "blocks"],
    })

    toast.success("Bloqueio criado com sucesso!")
    onSuccess?.()
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-6 max-w-md"
      >
        <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] items-start gap-x-3 gap-y-6">
          <DayField
            control={form.control}
            name="startDay"
            label="Início"
            day={startDay}
            onSelect={day => {
              if (endDay && endDay < day) form.setValue("endDay", undefined)
            }}
          />
          <TimeField
            control={form.control}
            name="startTime"
            label="Hora de início"
            time={startTime}
          />
          <DayField
            control={form.control}
            name="endDay"
            label="Fim"
            day={endDay}
            minDay={startDay}
          />
          <TimeField
            control={form.control}
            name="endTime"
            label="Hora de fim"
            time={endTime}
          />
        </div>

        <FormField
          control={form.control}
          name="reason"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Motivo</FormLabel>
              <FormControl>
                <Textarea {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <Button type="submit" className="ml-auto" disabled={isPending}>
          Salvar
          {isPending ? <Loader2 className="size-4 animate-spin ml-2" /> : null}
        </Button>
      </form>
    </Form>
  )
}

function DayField({
  control,
  name,
  label,
  day,
  minDay,
  onSelect,
}: {
  control: Control<Inputs>
  name: "startDay" | "endDay"
  label: string
  day: Date | undefined
  minDay?: Date
  onSelect?: (day: Date) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <FormControl>
                <Button
                  type="button"
                  variant="outline"
                  className={cn(
                    "w-full justify-start text-left font-normal",
                    !day && "text-muted-foreground"
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {day ? format(day, "dd/MM/yyyy") : "Escolha o dia"}
                </Button>
              </FormControl>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0">
              <Calendar
                mode="single"
                required
                selected={day}
                defaultMonth={day}
                disabled={minDay ? { before: minDay } : undefined}
                onSelect={selected => {
                  field.onChange(selected)
                  onSelect?.(selected)
                  setOpen(false)
                }}
              />
            </PopoverContent>
          </Popover>
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

function TimeField({
  control,
  name,
  label,
  time,
}: {
  control: Control<Inputs>
  name: "startTime" | "endTime"
  label: string
  time: string
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className="min-w-0 grid-cols-1">
          <FormLabel>
            <span className="sr-only">{label}</span>
            <span aria-hidden>Hora</span>
          </FormLabel>
          <div className="relative">
            <Clock2Icon className="text-muted-foreground pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2" />
            <FormControl>
              <Input
                {...field}
                type="time"
                className="min-w-0 appearance-none pr-2 pl-8 [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none"
                value={time}
              />
            </FormControl>
          </div>
          <FormMessage />
        </FormItem>
      )}
    />
  )
}
