import { boolean, pgTable, text, uuid } from "drizzle-orm/pg-core"
import { lifecycleDates } from "./utils"

export const admins = pgTable("admins", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name"),
  email: text("email").notNull().unique(),
  password: text("password").notNull(),
  // "superadmin": o administrador (ADMIN_EMAIL). "admin": gestor.
  role: text("role").notNull().default("admin"),
  active: boolean("active").notNull().default(true),
  ...lifecycleDates,
})

export type Admin = typeof admins.$inferSelect
export type NewAdmin = typeof admins.$inferInsert
