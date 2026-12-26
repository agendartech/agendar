import {
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core"
import { establishments } from "@/db/schema/establishments"

/** O que o cliente deixou de receber no WhatsApp. Null = recebe tudo. */
export const whatsappOptOutValues = ["birthday", "all"] as const

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").notNull().primaryKey().defaultRandom(),
    establishmentId: uuid("establishment_id")
      .notNull()
      .references(() => establishments.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    birthDate: timestamp("birth_date", { mode: "date" }),
    phoneNumber: text("phone_number").notNull(),
    cpf: text("cpf"),
    email: text("email"),
    state: text("state"),
    city: text("city"),
    address: text("address"),
    notes: text("notes"),
    whatsappOptOut: text("whatsapp_opt_out", { enum: whatsappOptOutValues }),
    // Ano do último parabéns enviado: um por ano.
    birthdayMessageYear: integer("birthday_message_year"),
    // Excluído pelo dono: fica só para os atendimentos já feitos seguirem nos
    // relatórios, sem nenhum dado pessoal (utils/archive.ts).
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  table => ({
    uniquePhonePerEstablishment: unique("unique_phone_per_establishment").on(
      table.establishmentId,
      table.phoneNumber
    ),
  })
)

export type Customers = typeof customers.$inferSelect
export type NewCustomers = typeof customers.$inferInsert
