import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core"

/**
 * Inscrições de notificação do navegador (Web Push), sem depender de app:
 * dono, profissional ou cliente ativam no celular e recebem os avisos de
 * agendamento mesmo com a página fechada.
 */
export const webPushSubscriptions = pgTable("web_push_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  // Quem recebe: id do partner, do employee ou do customer.
  ownerType: text("owner_type", {
    enum: ["partner", "employee", "customer"],
  }).notNull(),
  ownerId: uuid("owner_id").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
})

/** Chaves e ajustes gerados pela própria API (ex.: chaves VAPID). */
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
})
