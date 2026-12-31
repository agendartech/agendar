import {
  boolean,
  date,
  decimal,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"
import { customers } from "@/db/schema/customers"
import { establishments } from "@/db/schema/establishments"
import { paymentTypeEnum } from "@/db/schema/payment-type"
import { services } from "@/db/schema/services"
import { lifecycleDates } from "@/db/schema/utils"

/**
 * Clube de assinatura do salão: o cliente paga um valor fixo por mês e tem
 * os serviços cobertos (com limite mensal opcional). Não confundir com
 * `subscriptions`, que é o plano do próprio salão no Agendar.
 */
export const clubPlans = pgTable("club_plans", {
  id: uuid("id").notNull().primaryKey().defaultRandom(),
  establishmentId: uuid("establishment_id")
    .notNull()
    .references(() => establishments.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  // Mensalidade em reais ("99.90"), como services.price.
  price: decimal("price", { precision: 10, scale: 2 }).notNull(),
  // Atendimentos por mês cobertos; null = ilimitado.
  monthlyLimit: integer("monthly_limit"),
  active: boolean("active").notNull().default(true),
  ...lifecycleDates,
})

/**
 * Serviços que o plano cobre. Plano sem nenhuma linha aqui cobre todos os
 * serviços do salão.
 */
export const clubPlanServices = pgTable(
  "club_plan_services",
  {
    planId: uuid("plan_id")
      .notNull()
      .references(() => clubPlans.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
  },
  table => ({ pk: primaryKey({ columns: [table.planId, table.serviceId] }) })
)

export const clubMembershipStatusValues = [
  // Cliente assinou pelo link e ainda não pagou a primeira mensalidade.
  "pending",
  "active",
  "canceled",
] as const

export const clubMembershipStatusEnum = pgEnum(
  "club_membership_status",
  clubMembershipStatusValues
)

export const clubMemberships = pgTable(
  "club_memberships",
  {
    id: uuid("id").notNull().primaryKey().defaultRandom(),
    establishmentId: uuid("establishment_id")
      .notNull()
      .references(() => establishments.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => clubPlans.id, { onDelete: "restrict" }),
    status: clubMembershipStatusEnum("status").notNull().default("pending"),
    // Último dia coberto ("YYYY-MM-DD"). Cada mensalidade paga empurra um mês.
    paidUntil: date("paid_until"),
    // Mensalidade automática no cartão ativa: a cobrança sai no dia seguinte
    // ao vencimento, então há uns dias de tolerância (coverage.ts).
    autoRenew: boolean("auto_renew").notNull().default(false),
    // Último aviso de vencimento enviado ("YYYY-MM-DD:dias").
    renewalNotice: text("renewal_notice"),
    ...lifecycleDates,
  },
  table => ({
    byCustomer: index("club_memberships_customer_idx").on(table.customerId),
  })
)

/** Mensalidades recebidas: entram no faturamento pelo dia do pagamento. */
export const clubPayments = pgTable("club_payments", {
  id: uuid("id").notNull().primaryKey().defaultRandom(),
  establishmentId: uuid("establishment_id")
    .notNull()
    .references(() => establishments.id, { onDelete: "cascade" }),
  membershipId: uuid("membership_id").references(() => clubMemberships.id, {
    onDelete: "set null",
  }),
  customerId: uuid("customer_id").references(() => customers.id, {
    onDelete: "set null",
  }),
  planName: text("plan_name").notNull(),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  paymentType: paymentTypeEnum("payment_type").notNull(),
  // Pago pelo Mercado Pago: não passa pelo caixa da loja. Devolução entra
  // como linha negativa.
  online: boolean("online").notNull().default(false),
  paidAt: date("paid_at").notNull().defaultNow(),
  // Período que esta mensalidade cobre.
  periodStart: date("period_start").notNull(),
  periodEnd: date("period_end").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
})

export type ClubPlan = typeof clubPlans.$inferSelect
export type ClubMembership = typeof clubMemberships.$inferSelect
