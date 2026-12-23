import {
  boolean,
  date,
  decimal,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"
import { clubMemberships, clubPlans } from "@/db/schema/club"
import { customerServicePackages } from "@/db/schema/customer-service-packages"
import { customers } from "@/db/schema/customers"
import { establishments } from "@/db/schema/establishments"
import { packages } from "@/db/schema/packages"
import { lifecycleDates } from "@/db/schema/utils"

/**
 * Conta do Mercado Pago de cada loja, conectada pelo dono (OAuth). O dinheiro
 * cai direto nela. Os tokens são gravados cifrados (`utils/secret-box.ts`).
 */
export const paymentAccounts = pgTable("payment_accounts", {
  establishmentId: uuid("establishment_id")
    .primaryKey()
    .references(() => establishments.id, { onDelete: "cascade" }),
  mpUserId: text("mp_user_id").notNull(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  liveMode: boolean("live_mode").notNull().default(true),
  // Nome da conta no Mercado Pago, só para o dono reconhecer.
  label: text("label"),
  // O Mercado Pago recusou o acesso: o dono precisa conectar de novo.
  needsReconnect: boolean("needs_reconnect").notNull().default(false),
  ...lifecycleDates,
})

/** Mensalidade automática no cartão (assinatura do Mercado Pago). */
export const onlineSubscriptions = pgTable(
  "online_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    establishmentId: uuid("establishment_id")
      .notNull()
      .references(() => establishments.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => clubPlans.id, { onDelete: "cascade" }),
    // Preenchido quando a primeira mensalidade é paga.
    membershipId: uuid("membership_id").references(() => clubMemberships.id, {
      onDelete: "set null",
    }),
    mpPreapprovalId: text("mp_preapproval_id").unique(),
    // "canceling": cancelada aqui, falta o Mercado Pago confirmar.
    status: text("status", {
      enum: ["pending", "authorized", "paused", "canceling", "canceled"],
    })
      .notNull()
      .default("pending"),
    amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
    checkoutUrl: text("checkout_url"),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  table => ({
    byMembership: index("online_subscriptions_membership_idx").on(
      table.membershipId
    ),
  })
)

/** Cada pagamento online: pacote, mensalidade avulsa ou cobrança no cartão. */
export const onlinePayments = pgTable(
  "online_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    establishmentId: uuid("establishment_id")
      .notNull()
      .references(() => establishments.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["package", "club"] }).notNull(),
    // Nome do pacote ou do plano no momento da compra.
    description: text("description").notNull(),
    packageId: uuid("package_id").references(() => packages.id, {
      onDelete: "set null",
    }),
    planId: uuid("plan_id").references(() => clubPlans.id, {
      onDelete: "set null",
    }),
    purchaseId: uuid("purchase_id").references(
      () => customerServicePackages.id,
      { onDelete: "set null" }
    ),
    membershipId: uuid("membership_id").references(() => clubMemberships.id, {
      onDelete: "set null",
    }),
    subscriptionId: uuid("subscription_id").references(
      () => onlineSubscriptions.id,
      { onDelete: "set null" }
    ),
    status: text("status", { enum: ["pending", "approved", "expired"] })
      .notNull()
      .default("pending"),
    // Última tentativa ainda sem aprovação. Null: nem tentou pagar.
    attempt: text("attempt", { enum: ["waiting", "review", "refused"] }),
    // Virou pacote ou mensalidade. Pago e não ativado é devolvido inteiro.
    activated: boolean("activated").notNull().default(false),
    amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
    // O que sobra para a loja depois da taxa do Mercado Pago.
    netAmount: decimal("net_amount", { precision: 10, scale: 2 }),
    paymentType: text("payment_type", {
      enum: ["pix", "credit_card", "debit_card", "other"],
    }),
    mpPaymentId: text("mp_payment_id").unique(),
    checkoutUrl: text("checkout_url"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    // Mês coberto por esta mensalidade.
    periodStart: date("period_start"),
    periodEnd: date("period_end"),
    // Total já devolvido.
    refundedAmount: decimal("refunded_amount", { precision: 10, scale: 2 })
      .notNull()
      .default("0"),
    // Devolução pedida e ainda não concluída.
    refundAmount: decimal("refund_amount", { precision: 10, scale: 2 }),
    refundStatus: text("refund_status", {
      enum: ["pending", "failed", "done"],
    }),
    refundError: text("refund_error"),
    refundAttempts: integer("refund_attempts").notNull().default(0),
    refundTriedAt: timestamp("refund_tried_at", { withTimezone: true }),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  table => ({
    byEstablishment: index("online_payments_establishment_idx").on(
      table.establishmentId,
      table.createdAt
    ),
    byStatus: index("online_payments_status_idx").on(table.status),
  })
)

export type OnlinePayment = typeof onlinePayments.$inferSelect
export type OnlineSubscription = typeof onlineSubscriptions.$inferSelect
