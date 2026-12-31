import { sql } from "drizzle-orm"
import {
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import { establishments } from "./establishments"

/** Valores por forma de pagamento, em centavos. */
export type CashAmounts = {
  cash: number
  pix: number
  debit_card: number
  credit_card: number
  other: number
}

/**
 * Caixa (turno): abre com o fundo de troco; tudo o que for recebido enquanto
 * está aberto entra nele. No fechamento guarda o esperado e o contado.
 */
export const cashRegisters = pgTable(
  "cash_registers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    establishmentId: uuid("establishment_id")
      .notNull()
      .references(() => establishments.id, { onDelete: "cascade" }),
    openedAt: timestamp("opened_at").notNull().defaultNow(),
    openedByName: text("opened_by_name").notNull(),
    openingCents: integer("opening_cents").notNull().default(0),
    closedAt: timestamp("closed_at"),
    closedByName: text("closed_by_name"),
    expected: jsonb("expected").$type<
      CashAmounts & { salesCents: number; receipts: number }
    >(),
    counted:
      jsonb("counted").$type<
        Partial<Record<keyof CashAmounts, number | null>>
      >(),
    note: text("note"),
  },
  table => [
    // Só um caixa aberto por salão.
    uniqueIndex("cash_registers_one_open")
      .on(table.establishmentId)
      .where(sql`${table.closedAt} is null`),
  ]
)
