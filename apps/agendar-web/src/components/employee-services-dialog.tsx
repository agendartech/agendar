import { useQuery } from "@tanstack/react-query"
import { Download, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { WhatsAppIcon } from "@/components/whatsapp-button"
import { useEmployeeServices } from "@/hooks/use-employee-services"
import type { GetEmployeeServices } from "@/http/reports/get-employee-services"
import { downloadFile } from "@/lib/download-file"
import type { ServicesSheet } from "@/lib/employee-services-pdf"
import { inStoreApp, shareFileInStoreApp } from "@/lib/store-app"
import { formatPriceFromCents } from "@/lib/utils"
import { whatsappLink } from "@/lib/whatsapp"

// Saem com valor zero: o motivo aparece ao lado do cliente.
const COVERED_BY: Record<string, string> = {
  package: "Pacote",
  loyalty: "Fidelidade",
  subscription: "Assinatura",
}

const money = (cents: number) => formatPriceFromCents(String(cents))
const day = (date: string) => date.split("-").reverse().join("/")
const coveredBy = (type: string | null) =>
  type && COVERED_BY[type] ? ` · ${COVERED_BY[type]}` : ""
const countLabel = (count: number) =>
  `${count} ${count === 1 ? "serviço" : "serviços"}`

/** Planilha do profissional: cada serviço do período, com valor e comissão. */
export function EmployeeServicesDialog({
  employee,
  params,
  onClose,
}: {
  employee: { id: string; name: string }
  params: { startDate: string; endDate: string }
  onClose: () => void
}) {
  const { data, isLoading, isError } = useEmployeeServices({
    employeeId: employee.id,
    ...params,
  })

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="flex max-h-[85dvh] flex-col p-4 sm:max-w-2xl sm:p-6">
        <DialogHeader className="pr-6 text-left">
          <DialogTitle>{employee.name}</DialogTitle>
          <DialogDescription>
            Serviços concluídos de {day(params.startDate)} a{" "}
            {day(params.endDate)}
          </DialogDescription>
        </DialogHeader>

        {!data?.items.length ? (
          <div className="flex min-h-40 items-center justify-center text-sm text-muted-foreground">
            {isLoading ? (
              <Loader2 className="size-6 animate-spin" />
            ) : isError ? (
              "Não foi possível carregar os serviços"
            ) : (
              "Nenhum serviço concluído no período"
            )}
          </div>
        ) : (
          <div className="min-h-0 overflow-auto rounded-lg border">
            <table className="w-full text-xs sm:text-sm">
              <TableHeader className="sticky top-0 bg-muted">
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Serviço</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead className="text-right">Comissão</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map(item => (
                  <TableRow key={item.id}>
                    <TableCell className="align-top tabular-nums">
                      {day(item.date).slice(0, 5)}
                    </TableCell>
                    <TableCell className="align-top whitespace-normal">
                      <span className="block font-medium">{item.service}</span>
                      <span className="block text-xs text-muted-foreground">
                        {item.customer}
                        {coveredBy(item.paymentType)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right align-top tabular-nums">
                      {money(item.revenueInCents)}
                    </TableCell>
                    <TableCell className="text-right align-top tabular-nums">
                      {money(item.commissionInCents)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter className="sticky bottom-0 bg-muted font-semibold">
                <TableRow>
                  <TableCell colSpan={2} className="whitespace-normal">
                    Total ({countLabel(data.items.length)})
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {money(data.totalRevenueInCents)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {money(data.totalCommissionInCents)}
                  </TableCell>
                </TableRow>
              </TableFooter>
            </table>
          </div>
        )}
        {!!data?.items.length && (
          <SheetActions employee={employee.name} params={params} data={data} />
        )}
      </DialogContent>
    </Dialog>
  )
}

function SheetActions({
  employee,
  params,
  data,
}: {
  employee: string
  params: { startDate: string; endDate: string }
  data: GetEmployeeServices
}) {
  // Carregado ao abrir a planilha: o iPhone só deixa compartilhar se o
  // arquivo ficar pronto na hora do toque.
  const { data: pdf, isError } = useQuery({
    queryKey: ["employee-services-pdf"],
    queryFn: () => import("@/lib/employee-services-pdf"),
    staleTime: Number.POSITIVE_INFINITY,
  })
  const period = `${day(params.startDate)} a ${day(params.endDate)}`

  function createFile() {
    if (!pdf) return null
    const sheet: ServicesSheet = {
      establishment: data.establishment,
      employee,
      period,
      rows: data.items.map(item => ({
        date: day(item.date),
        service: item.service,
        customer: `${item.customer}${coveredBy(item.paymentType)}`,
        revenue: money(item.revenueInCents),
        commission: money(item.commissionInCents),
      })),
      totalLabel: `Total (${countLabel(data.items.length)})`,
      totalRevenue: money(data.totalRevenueInCents),
      totalCommission: money(data.totalCommissionInCents),
    }
    const slug = employee
      .normalize("NFD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .toLowerCase()
    return new File(
      [pdf.employeeServicesPdf(sheet)],
      `servicos-${slug}-${params.startDate}-a-${params.endDate}.pdf`,
      { type: "application/pdf" }
    )
  }

  async function sendByWhatsApp() {
    const file = createFile()
    if (!file) return
    if (inStoreApp) {
      await shareFileInStoreApp(file)
      return
    }

    // No celular o PDF vai anexado, e a pessoa escolhe o WhatsApp e o contato.
    const isPhone = window.matchMedia("(pointer: coarse)").matches
    if (isPhone && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] })
      } catch (error) {
        // Fechar a lista sem escolher também cai aqui.
        if ((error as Error).name !== "AbortError") {
          toast.error("Não foi possível compartilhar. Baixe o PDF e envie.")
        }
      }
      return
    }

    // No computador o WhatsApp não recebe arquivo por link: abre a conversa
    // com o resumo e baixa o PDF para anexar.
    const message = [
      `Olá, ${employee}! Seus serviços de ${period}:`,
      `Serviços: ${data.items.length}`,
      `Total dos serviços: ${money(data.totalRevenueInCents)}`,
      `Total da comissão: ${money(data.totalCommissionInCents)}`,
    ].join("\n")
    window.open(whatsappLink(data.phone, message), "_blank", "noopener")
    downloadFile(file)
    toast.success("PDF baixado. Anexe na conversa do WhatsApp.")
  }

  return (
    <div className="grid grid-cols-[auto_1fr] gap-2 sm:grid-cols-2">
      {isError && (
        <p className="text-sm col-span-2 text-destructive">
          Não foi possível preparar o PDF. Atualize a página.
        </p>
      )}
      <Button
        variant="outline"
        disabled={!pdf}
        onClick={() => {
          const file = createFile()
          if (!file) return
          if (inStoreApp) shareFileInStoreApp(file)
          else downloadFile(file)
        }}
      >
        <Download className="size-4" /> Baixar PDF
      </Button>
      <Button disabled={!pdf} onClick={sendByWhatsApp}>
        <WhatsAppIcon className="size-4" /> Enviar por WhatsApp
      </Button>
    </div>
  )
}
