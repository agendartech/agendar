import { relations } from "drizzle-orm"
import {
  boolean,
  date,
  decimal,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"
import { appointments } from "@/db/schema/appointments"
import { customers } from "@/db/schema/customers"
import { employees } from "@/db/schema/employees"
import { establishments } from "@/db/schema/establishments"
import { paymentTypeEnum } from "@/db/schema/payment-type"
import { lifecycleDates } from "@/db/schema/utils"

/** Produtos que o salão vende no balcão (shampoo, pomada, etc). */
export const products = pgTable("products", {
  id: uuid("id").notNull().primaryKey().defaultRandom(),
  establishmentId: uuid("establishment_id")
    .notNull()
    .references(() => establishments.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  // URL da foto (Firebase Storage, enviada pelo painel como nos serviços).
  image: text("image"),
  // Preço de venda e custo em reais ("10.50"), como em services.price.
  price: decimal("price", { precision: 10, scale: 2 }).notNull(),
  cost: decimal("cost", { precision: 10, scale: 2 }).notNull().default("0"),
  stock: integer("stock").notNull().default(0),
  active: boolean("active").notNull().default(true),
  ...lifecycleDates,
})

/**
 * Venda de produto lançada na comanda do cliente. Guarda nome, preço e custo
 * do momento da venda, para o histórico não mudar se o produto for editado
 * ou apagado.
 */
export const productSales = pgTable("product_sales", {
  id: uuid("id").notNull().primaryKey().defaultRandom(),
  establishmentId: uuid("establishment_id")
    .notNull()
    .references(() => establishments.id, { onDelete: "cascade" }),
  productId: uuid("product_id").references(() => products.id, {
    onDelete: "set null",
  }),
  customerId: uuid("customer_id").references(() => customers.id, {
    onDelete: "set null",
  }),
  appointmentId: uuid("appointment_id").references(() => appointments.id, {
    onDelete: "set null",
  }),
  // Quem lançou a venda, quando foi um profissional (null = dono).
  employeeId: uuid("employee_id").references(() => employees.id, {
    onDelete: "set null",
  }),
  productName: text("product_name").notNull(),
  quantity: integer("quantity").notNull(),
  unitPrice: decimal("unit_price", { precision: 10, scale: 2 }).notNull(),
  unitCost: decimal("unit_cost", { precision: 10, scale: 2 }).notNull(),
  paymentType: paymentTypeEnum("payment_type").notNull(),
  // false = lançado na comanda e ainda não pago (ver stockTaken). Vira
  // true quando a comanda fecha ou o cliente paga no balcão.
  paid: boolean("paid").notNull().default(true),
  // false = lançado pelo cliente no link público: a baixa no estoque só
  // acontece quando o salão recebe (ver payOpenSales).
  stockTaken: boolean("stock_taken").notNull().default(true),
  // Dia da venda no fuso do salão ("YYYY-MM-DD"), o mesmo da comanda: é o
  // que os relatórios filtram, como appointments.date.
  saleDate: date("sale_date").notNull().defaultNow(),
  // Quando o dinheiro entrou (caixa); null enquanto aberta na comanda.
  paidAt: timestamp("paid_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
})

export const productsRelations = relations(products, ({ one }) => ({
  establishment: one(establishments, {
    fields: [products.establishmentId],
    references: [establishments.id],
  }),
}))

export type Product = typeof products.$inferSelect
export type ProductSale = typeof productSales.$inferSelect
