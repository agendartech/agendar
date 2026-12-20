import { useMutation, useQuery } from "@tanstack/react-query"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Loader2, Receipt } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type { PaymentType } from "@/http/appointments/checkin"
import { type CloseTabItem, closeTab } from "@/http/appointments/close-tab"
import {
  type Appointment,
  getAppointments,
} from "@/http/appointments/get-appointments"
import { formatPriceFromCents } from "@/lib/utils"

/** Valor em centavos de um item da comanda, como no check-out individual. */
function itemAmount(appointment: Appointment) {
  const pkg = appointment.package
  if (pkg?.paid) return "0"
  if (pkg) return pkg.price
  return appointment.service.servicePrice
}

/**
 * Comanda do cliente: junta todos os agendamentos ainda abertos dele no dia
 * e fecha tudo de uma vez, com uma forma de pagamento.
 */
export function TabDialog({
  data,
  onSuccess,
}: {
  data: Appointment
  onSuccess: () => void
}) {
  const [open, setOpen] = useState(false)
  const [paymentType, setPaymentType] = useState<PaymentType>("pix")
  const [notes, setNotes] = useState("")

  const day = format(new Date(data.startTime), "yyyy-MM-dd")

  const { data: tab, isLoading } = useQuery({
    queryKey: ["tab", data.customer.id, day],
    queryFn: () =>
      getAppointments({
        customerId: data.customer.id,
        startDate: day,
        endDate: day,
        status: "scheduled",
        perPage: 100,
      }),
    enabled: open,
  })

  const items = tab?.appointments ?? []
  const totalCents = items.reduce(
    (sum, item) => sum + Number(itemAmount(item) || 0),
    0
  )

  const { mutate, isPending } = useMutation({
    mutationFn: closeTab,
    onSuccess: () => {
      toast.success("Comanda fechada!")
      setOpen(false)
      onSuccess()
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message ?? "Falha ao fechar a comanda")
    },
  })

  function handleClose() {
    const payload: CloseTabItem[] = items.map(item => ({
      appointmentId: item.id,
      // Sessão de pacote já pago continua sendo paga pelo pacote.
      paymentType: item.package?.paid ? "package" : paymentType,
      paymentAmount: itemAmount(item),
    }))
    mutate({ items: payload, paymentNote: notes || undefined })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Receipt className="size-4" />
          Comanda
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Comanda de {data.customer.name}</DialogTitle>
          <DialogDescription>
            Serviços em aberto em{" "}
            {format(new Date(data.startTime), "dd/MM/yyyy", { locale: ptBR })}.
            Fechar a comanda conclui todos de uma vez.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="size-6 animate-spin" />
          </div>
        ) : (
          <div className="space-y-4">
            <ul className="divide-y rounded-md border">
              {items.map(item => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 p-3 text-sm"
                >
                  <div>
                    <p className="font-medium">{item.service.name}</p>
                    <p className="text-muted-foreground">
                      {format(new Date(item.startTime), "HH:mm")} ·{" "}
                      {item.professional.name}
                      {item.package && ` · 📦 ${item.package.name}`}
                    </p>
                  </div>
                  <span className="whitespace-nowrap font-medium">
                    {item.package?.paid
                      ? "Pacote"
                      : formatPriceFromCents(itemAmount(item))}
                  </span>
                </li>
              ))}
              <li className="flex items-center justify-between p-3 font-semibold">
                <span>Total</span>
                <span>{formatPriceFromCents(String(totalCents))}</span>
              </li>
            </ul>

            <div className="space-y-2">
              <p className="text-sm font-medium">Forma de pagamento</p>
              <Select
                value={paymentType}
                onValueChange={value => setPaymentType(value as PaymentType)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pix">Pix</SelectItem>
                  <SelectItem value="credit_card">Cartão de Crédito</SelectItem>
                  <SelectItem value="debit_card">Cartão de Débito</SelectItem>
                  <SelectItem value="cash">Dinheiro</SelectItem>
                  <SelectItem value="other">Outro</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">Anotações</p>
              <Textarea
                value={notes}
                onChange={event => setNotes(event.target.value)}
              />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
          >
            Voltar
          </Button>
          <Button
            onClick={handleClose}
            disabled={isPending || isLoading || items.length === 0}
          >
            {isPending && <Loader2 className="size-4 animate-spin" />}
            Fechar comanda
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
