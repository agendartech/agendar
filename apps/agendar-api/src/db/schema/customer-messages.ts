import { boolean, pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core"
import { establishments } from "@/db/schema/establishments"
import { lifecycleDates } from "@/db/schema/utils"

export const customerMessageKinds = [
  "confirmation",
  "reminder",
  "cancellation",
  "birthday",
] as const
export type CustomerMessageKind = (typeof customerMessageKinds)[number]

/**
 * Mensagens de WhatsApp ao cliente que o dono ligou, desligou ou editou. Sem
 * linha, vale o padrão de utils/customer-messages.ts.
 */
export const customerMessages = pgTable(
  "customer_messages",
  {
    establishmentId: uuid("establishment_id")
      .notNull()
      .references(() => establishments.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: customerMessageKinds }).notNull(),
    enabled: boolean("enabled").notNull(),
    // Null = texto padrão.
    body: text("body"),
    ...lifecycleDates,
  },
  table => [primaryKey({ columns: [table.establishmentId, table.kind] })]
)
