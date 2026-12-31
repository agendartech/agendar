import { jsPDF } from "jspdf"
import { autoTable } from "jspdf-autotable"

export type ServicesSheet = {
  establishment: string
  employee: string
  period: string
  rows: {
    date: string
    service: string
    customer: string
    revenue: string
    commission: string
  }[]
  totalLabel: string
  totalRevenue: string
  totalCommission: string
}

// A fonte padrão do PDF só tem letras latinas: emoji sairia como rabisco. O
// Intl separa "R$" do número com um espaço especial.
const plain = (text: string) =>
  text
    .replace(/\s/g, " ")
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\xFF]/g, "")
    .trim()

/** Planilha do profissional em PDF (A4), com os totais no fim. */
export function employeeServicesPdf(sheet: ServicesSheet) {
  const doc = new jsPDF()
  const left = 14

  doc.setFontSize(16)
  doc.text(plain(sheet.employee), left, 18, { maxWidth: 180 })
  doc.setFontSize(10)
  doc.setTextColor(100)
  doc.text(plain(sheet.establishment), left, 25, { maxWidth: 180 })
  doc.text(plain(`Serviços concluídos de ${sheet.period}`), left, 31)

  const right = { halign: "right" } as const
  autoTable(doc, {
    startY: 37,
    margin: { left, right: left },
    theme: "grid",
    showFoot: "lastPage",
    head: [
      [
        "Data",
        "Serviço",
        "Cliente",
        { content: "Valor", styles: right },
        { content: "Comissão", styles: right },
      ],
    ],
    body: sheet.rows.map(row =>
      [row.date, row.service, row.customer, row.revenue, row.commission].map(
        plain
      )
    ),
    foot: [
      [
        { content: plain(sheet.totalLabel), colSpan: 3 },
        { content: plain(sheet.totalRevenue), styles: right },
        { content: plain(sheet.totalCommission), styles: right },
      ],
    ],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [37, 99, 235] },
    footStyles: { fillColor: [241, 245, 249], textColor: 20 },
    columnStyles: {
      0: { cellWidth: 22 },
      3: { cellWidth: 28, ...right },
      4: { cellWidth: 28, ...right },
    },
  })

  return doc.output("blob")
}
