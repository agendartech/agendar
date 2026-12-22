import {
  date,
  decimal,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core"
import { employees } from "@/db/schema/employees"
import { establishments } from "@/db/schema/establishments"
import { lifecycleDates } from "@/db/schema/utils"

export const expenseKindValues = ["fixed", "variable"] as const

export const expenseKindEnum = pgEnum("expense_kind", expenseKindValues)

/**
 * Despesas lançadas pelo dono. A fixa se repete todo mês, de `starts_on` até
 * `end_month`; a variável vale só no dia `starts_on`. Comissões e folha não
 * ficam aqui: são calculadas (routes/expenses).
 */
export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").notNull().primaryKey().defaultRandom(),
    establishmentId: uuid("establishment_id")
      .notNull()
      .references(() => establishments.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: expenseKindEnum("kind").notNull(),
    // Fixa: dia 1 do primeiro mês. Variável: dia da despesa.
    startsOn: date("starts_on").notNull(),
    // Só da fixa: dia 1 do último mês em que ela vale; null = segue valendo.
    endMonth: date("end_month"),
    ...lifecycleDates,
  },
  table => ({
    byEstablishment: index("expenses_establishment_idx").on(
      table.establishmentId
    ),
  })
)

/**
 * Valor da despesa a partir de `month` (dia 1), até a próxima linha. Mudar o
 * valor de uma fixa cria outra linha, sem alterar os meses anteriores.
 */
export const expenseAmounts = pgTable(
  "expense_amounts",
  {
    id: uuid("id").notNull().primaryKey().defaultRandom(),
    expenseId: uuid("expense_id")
      .notNull()
      .references(() => expenses.id, { onDelete: "cascade" }),
    month: date("month").notNull(),
    amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  },
  table => ({
    onePerMonth: unique("expense_amounts_expense_month").on(
      table.expenseId,
      table.month
    ),
  })
)

/**
 * Histórico da folha: salário mensal de `start_month` a `end_month` (dia 1
 * de cada mês; null = vigente). Mudar o salário, desativar ou excluir o
 * profissional encerra a linha, sem alterar os meses anteriores.
 */
export const employeeSalaries = pgTable(
  "employee_salaries",
  {
    id: uuid("id").notNull().primaryKey().defaultRandom(),
    establishmentId: uuid("establishment_id")
      .notNull()
      .references(() => establishments.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id").references(() => employees.id, {
      onDelete: "set null",
    }),
    // Usado quando o profissional já foi excluído.
    employeeName: text("employee_name").notNull(),
    amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
    startMonth: date("start_month").notNull(),
    endMonth: date("end_month"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  table => ({
    byEstablishment: index("employee_salaries_establishment_idx").on(
      table.establishmentId
    ),
  })
)

export type Expense = typeof expenses.$inferSelect
export type ExpenseAmount = typeof expenseAmounts.$inferSelect
