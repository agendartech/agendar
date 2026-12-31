import { relations } from "drizzle-orm"
import {
  boolean,
  decimal,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"
import { appointments } from "@/db/schema/appointments"
import { employeeServices } from "@/db/schema/employee-services"
import { establishments } from "@/db/schema/establishments"
import {
  DEFAULT_EMPLOYEE_COLOR,
  type EmployeeColor,
} from "@/utils/employee-colors"

export const employees = pgTable("employees", {
  id: uuid("id").notNull().primaryKey().defaultRandom(),
  establishmentId: uuid("establishment_id")
    .notNull()
    .references(() => establishments.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  active: boolean("active").default(true).notNull(),
  email: text("email"),
  phone: text("phone"),
  address: text("address"),
  avatarUrl: text("avatarUrl"),
  biography: text("biography"),
  color: text("color")
    .$type<EmployeeColor>()
    .notNull()
    .default(DEFAULT_EMPLOYEE_COLOR),
  password: text("password"),
  // Acessos liberados pelo dono (utils/employee-permissions.ts).
  permissions: text("permissions").array().notNull().default([]),
  // Salário mensal em reais; null = só comissão. O histórico que entra nas
  // despesas fica em employee_salaries (utils/payroll.ts).
  salary: decimal("salary", { precision: 10, scale: 2 }),
  // Excluído pelo dono: some das telas, mas continua no banco para os
  // atendimentos já feitos seguirem nos relatórios (utils/archive.ts).
  deletedAt: timestamp("deleted_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
})

export const employeesRelations = relations(employees, ({ one, many }) => ({
  establishment: one(establishments, {
    fields: [employees.establishmentId],
    references: [establishments.id],
    relationName: "establishmentEmployees",
  }),
  employeeServices: many(employeeServices, {
    relationName: "employeeEmployeeServices",
  }),
  appointments: many(appointments, {
    relationName: "employeeAppointments",
  }),
}))

export type Employees = typeof employees.$inferSelect
export type NewEmployees = typeof employees.$inferInsert
