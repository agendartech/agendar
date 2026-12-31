import { relations } from "drizzle-orm"
import { boolean, pgTable, text, uuid } from "drizzle-orm/pg-core"
import { employees } from "@/db/schema/employees"
import { packages } from "@/db/schema/packages"
import { categories } from "./categories"
import { partners } from "./partners"
import { lifecycleDates } from "./utils"

export const establishments = pgTable("establishments", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => partners.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  theme: text("theme").notNull().default("blue"),
  about: text("about"),
  slug: text("slug").notNull().unique(),
  logoUrl: text("logoUrl"),
  bannerUrl: text("bannerUrl"),
  phone: text("phone"),
  servicesPerformed: text("services_performed"),
  activeCustomers: text("active_customers"),
  experienceTime: text("experience_time"),
  googleMapsLink: text("google_maps_link"),
  address: text("address"),
  active: boolean("active").default(true).notNull(),
  // Clube de assinatura para clientes: só aparece no link público e na
  // comanda quando o dono ativa.
  clubEnabled: boolean("club_enabled").default(false).notNull(),
  // Pacotes de serviços: desligado, somem do painel e do link (os pacotes e
  // o saldo de quem já comprou continuam guardados).
  packagesEnabled: boolean("packages_enabled").default(false).notNull(),
  // Venda de produtos: desligada, eles somem do painel, da comanda e do link
  // (cadastro, estoque e itens já lançados continuam guardados).
  productsEnabled: boolean("products_enabled").default(false).notNull(),
  // Como o cliente paga pacotes e assinaturas pelo link. Online só com a conta
  // do Mercado Pago conectada (payment_accounts).
  onlinePaymentEnabled: boolean("online_payment_enabled")
    .default(false)
    .notNull(),
  storePaymentEnabled: boolean("store_payment_enabled").default(true).notNull(),
  // Cadastro de clientes: "simple" (nome, telefone e nascimento) ou "full".
  customerSignupMode: text("customer_signup_mode", {
    enum: ["simple", "full"],
  })
    .default("simple")
    .notNull(),

  ...lifecycleDates,
})

export const establishmentsRelations = relations(
  establishments,
  ({ one, many }) => ({
    establishmentPartners: one(partners, {
      fields: [establishments.ownerId],
      references: [partners.id],
      relationName: "partnerEstablishments",
    }),
    servicePackages: many(packages, {
      relationName: "establishmentServicePackages",
    }),
    categories: many(categories, { relationName: "establishmentCategories" }),
    employees: many(employees, { relationName: "establishmentEmployees" }),
  })
)

export type Establishment = typeof establishments.$inferSelect
export type NewEstablishment = typeof establishments.$inferInsert
