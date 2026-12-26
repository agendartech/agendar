import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation } from "@tanstack/react-query"
import { Loader2, Trash2, X } from "lucide-react"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import { z } from "zod"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Textarea } from "@/components/ui/textarea"
import { useAuth } from "@/hooks/use-auth"
import { cancelAppointment } from "@/http/appointments/cancel-appointment"
import type { Appointment } from "@/http/appointments/get-appointments"
import { canAccess } from "@/lib/employee-permissions"
import { getErrorMessage } from "@/lib/error-message"

const cancelSchema = z.object({
  reason: z.string().trim().min(1, "Informe o motivo").max(500),
})

type CancelFormValues = z.infer<typeof cancelSchema>

/**
 * Cancela o agendamento, com motivo obrigatório. Na comanda (`fromTab`) o
 * mesmo cancelamento aparece como "Excluir". O dono vê quem cancelou, quando
 * e por quê em Agenda > Cancelados.
 */
export function CancelDialog({
  data,
  fromTab = false,
  onSuccess,
}: {
  data: Appointment
  fromTab?: boolean
  onSuccess: () => void
}) {
  const { role, employee } = useAuth()
  const [open, setOpen] = useState(false)

  const form = useForm<CancelFormValues>({
    resolver: zodResolver(cancelSchema),
    defaultValues: {
      reason: "",
    },
  })

  const { mutate, isPending } = useMutation({
    mutationFn: cancelAppointment,
    onSuccess: () => {
      onSuccess()
      setOpen(false)
      form.reset()
    },
    onError: error => {
      toast.error(getErrorMessage(error))
    },
  })

  const handleSubmit = (values: CancelFormValues) => {
    mutate({
      appointmentId: data.id,
      reason: values.reason,
    })
  }

  // O dono libera por profissional; a API confere de novo.
  if (!canAccess({ role, employee }, "excluir_servicos")) return null

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {fromTab ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-red-600 hover:text-red-700"
            aria-label={`Excluir ${data.service.name} da comanda`}
          >
            <Trash2 className="size-3.5" />
            Excluir
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="border-red-200 bg-red-50 text-red-600 hover:bg-red-100 hover:text-red-700"
          >
            <X className="h-4 w-4" />
            Cancelar
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>
            {fromTab ? "Excluir serviço da comanda" : "Cancelar agendamento"}
          </DialogTitle>
          <DialogDescription>
            <strong>{data.service.name}</strong> de{" "}
            <strong>{data.customer.name}</strong> não será cobrado e vai para os
            cancelados da agenda. O motivo, seu nome e a hora ficam guardados
            para o dono do negócio.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleSubmit)}
            className="space-y-4 py-2"
          >
            <FormField
              control={form.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Motivo</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Ex.: cliente desistiu do serviço"
                      maxLength={500}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Voltar
              </Button>
              <Button type="submit" disabled={isPending} variant="destructive">
                {isPending && <Loader2 className="animate-spin size-4 mr-2" />}
                {fromTab ? "Excluir serviço" : "Confirmar cancelamento"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
