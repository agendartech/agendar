import { pgEnum } from "drizzle-orm/pg-core"

// Módulo sem dependências de propósito: appointments e products usam o enum,
// e importá-lo de appointments.ts criava um ciclo que quebrava o build de
// produção (paymentTypeEnum chegava undefined em products.ts).
export const paymentTypeValues = [
  "pix",
  "credit_card",
  "debit_card",
  "cash",
  "package",
  "loyalty",
  // Serviço coberto pela assinatura do cliente (clube): sai sem cobrança.
  "subscription",
  "other",
] as const

export const paymentTypeEnum = pgEnum("payment_type", paymentTypeValues)
