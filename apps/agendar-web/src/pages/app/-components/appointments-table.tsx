import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Briefcase, Calendar, Clock } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

import type { Appointment } from "@/http/appointments/get-appointments"
import { CancelDialog } from "./cancel-dialog"
import { CheckinDialog } from "./checkin-dialog"
import { TabDialog } from "./tab-dialog"

interface AppointmentsTableProps {
  appointments: Appointment[]
  onInvalidateQueries: () => void
}

const statusMap = {
  scheduled: { label: "Agendado", variant: "scheduled" as const },
  completed: { label: "Concluído", variant: "completed" as const },
  canceled: { label: "Cancelado", variant: "canceled" as const },
}

export function AppointmentsTable({
  appointments,
  onInvalidateQueries,
}: AppointmentsTableProps) {
  const handleCheckinSuccess = () => {
    toast.success("Check-out realizado com sucesso!")
    onInvalidateQueries()
  }

  // Clientes com mais de um serviço em aberto no mesmo dia ganham comanda.
  const openPerCustomerDay = new Map<string, number>()
  const tabKey = (appointment: Appointment) =>
    `${appointment.customer.id}|${format(appointment.startTime, "yyyy-MM-dd")}`
  for (const appointment of appointments) {
    if (appointment.status !== "scheduled") continue
    const key = tabKey(appointment)
    openPerCustomerDay.set(key, (openPerCustomerDay.get(key) ?? 0) + 1)
  }

  const handleCancelSuccess = () => {
    toast.success("Agendamento cancelado com sucesso!")
    onInvalidateQueries()
  }

  return (
    <div className="overflow-x-auto">
      <Table className="min-w-full">
        <TableHeader>
          <TableRow>
            <TableHead>Cliente</TableHead>
            <TableHead>Profissional</TableHead>
            <TableHead>Serviço</TableHead>
            <TableHead>Data/Hora</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Ação</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {appointments.map(appointment => {
            const employeeColor = appointment.professional.color
            return (
              <TableRow
                key={appointment.id}
                className="hover:bg-muted/50 transition-colors"
              >
                <TableCell>
                  <div className="flex items-center gap-2">
                    <p className="font-medium text-foreground text-sm">
                      {appointment.customer.name}
                    </p>
                    {appointment.package && (
                      <div className="flex items-center gap-1">
                        <Badge variant="outline" className="text-xs">
                          📦 Pacote
                        </Badge>
                      </div>
                    )}
                  </div>
                </TableCell>

                <TableCell>
                  <div className="flex items-center gap-2 text-sm">
                    <span
                      className="flex h-6 w-6 items-center justify-center rounded-full"
                      style={{ backgroundColor: `${employeeColor}26` }}
                    >
                      <Briefcase
                        className="h-3.5 w-3.5"
                        style={{ color: employeeColor }}
                      />
                    </span>
                    <span
                      className="font-medium"
                      style={{ color: employeeColor }}
                    >
                      {appointment.professional.name}
                    </span>
                  </div>
                </TableCell>

                <TableCell>
                  <p className="text-sm font-medium">
                    {appointment.service.name}
                  </p>
                </TableCell>

                <TableCell>
                  <div className="space-y-1 text-sm">
                    <div className="flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {format(appointment.startTime, "dd/MM/yyyy", {
                        locale: ptBR,
                      })}
                    </div>
                    <div className="flex items-center gap-1 text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      {format(appointment.startTime, "HH:mm", {
                        locale: ptBR,
                      })}{" "}
                      -{" "}
                      {format(appointment.endTime, "HH:mm", {
                        locale: ptBR,
                      })}
                    </div>
                  </div>
                </TableCell>

                <TableCell>
                  <Badge
                    variant={
                      statusMap[appointment.status as keyof typeof statusMap]
                        ?.variant || "default"
                    }
                  >
                    {statusMap[appointment.status as keyof typeof statusMap]
                      ?.label || appointment.status}
                  </Badge>
                </TableCell>

                <TableCell className="text-right">
                  {appointment.status === "scheduled" && (
                    <div className="flex gap-2 justify-end">
                      {(openPerCustomerDay.get(tabKey(appointment)) ?? 0) >
                        1 && (
                        <TabDialog
                          data={appointment}
                          onSuccess={onInvalidateQueries}
                        />
                      )}
                      <CheckinDialog
                        onSuccess={handleCheckinSuccess}
                        data={appointment}
                      />
                      <CancelDialog
                        onSuccess={handleCancelSuccess}
                        data={appointment}
                      />
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
