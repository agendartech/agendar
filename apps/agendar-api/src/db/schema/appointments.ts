import { relations } from "drizzle-orm"
import {
  boolean,
  date,
  decimal,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"
import { customerServicePackages } from "@/db/schema/customer-service-packages"
import { customerServicePackageUsages } from "@/db/schema/customer-service-packages-usages"
import { customers } from "@/db/schema/customers"
import { employees } from "@/db/schema/employees"
import { establishments } from "@/db/schema/establishments"
import { paymentTypeEnum, paymentTypeValues } from "@/db/schema/payment-type"
import { services } from "@/db/schema/services"

export const appointmentStatusValues = [
  "scheduled",
  "completed",
  "canceled",
] as const

export const appointmentStatusEnum = pgEnum(
  "appointment_status",
  appointmentStatusValues
)

export { paymentTypeEnum, paymentTypeValues }

export const appointments = pgTable("appointments", {
  id: uuid("id").notNull().primaryKey().defaultRandom(),
  employeeId: uuid("employee_id")
    .notNull()
    .references(() => employees.id, { onDelete: "cascade" }),
  serviceId: uuid("service_id")
    .notNull()
    .references(() => services.id, { onDelete: "cascade" }),
  establishmentId: uuid("establishment_id")
    .notNull()
    .references(() => establishments.id, { onDelete: "cascade" }),
  customerId: uuid("customer_id")
    .notNull()
    .references(() => customers.id, { onDelete: "cascade" }),
  startTime: timestamp("start_time").notNull(),
  endTime: timestamp("end_time").notNull(),
  date: date("date").notNull(),
  status: appointmentStatusEnum("status").notNull().default("scheduled"),
  checkin: boolean("checkin").notNull().default(false),
  checkinAt: timestamp("checkin_at"),
  // "Pronto": quando o profissional marcou que o serviço foi feito. Não cobra;
  // na comanda o serviço já vem selecionado.
  serviceDoneAt: timestamp("service_done_at"),
  paymentType: paymentTypeEnum("payment_type"),
  paymentAmount: decimal("payment_amount", { precision: 10, scale: 2 }),
  paymentNote: text("payment_note"),
  // Base da comissão quando o valor pago não serve (assinatura do clube sai
  // com valor 0): preço do serviço no momento. Null = usa paymentAmount.
  commissionBase: decimal("commission_base", { precision: 10, scale: 2 }),
  // Percentual (0 a 1) no momento da conclusão: mudar a comissão depois não
  // altera os atendimentos já feitos. Ver utils/commission-sql.ts.
  commissionRate: decimal("commission_rate", { precision: 5, scale: 4 }),
  // Momento em que foi concluído (pagamento recebido): é o que o caixa soma.
  completedAt: timestamp("completed_at"),
  // Cancelado (ou excluído da comanda): quem, quando e por quê, para o dono
  // consultar. O nome fica gravado: continua certo se a pessoa sair.
  canceledAt: timestamp("canceled_at"),
  canceledBy: text("canceled_by"),
  cancelReason: text("cancel_reason"),
  // Lembrete de 1 hora antes já enviado (evita mandar de novo).
  reminderSentAt: timestamp("reminder_sent_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  customerServicePackageId: uuid("customer_service_package_id").references(
    () => customerServicePackages.id
  ),
})

export const appointmentsRelations = relations(appointments, ({ one }) => ({
  employee: one(employees, {
    fields: [appointments.employeeId],
    references: [employees.id],
    relationName: "employeeAppointments",
  }),
  service: one(services, {
    fields: [appointments.serviceId],
    references: [services.id],
    relationName: "serviceAppointments",
  }),
  customer: one(customers, {
    fields: [appointments.customerId],
    references: [customers.id],
    relationName: "customerAppointments",
  }),
  packageAppointment: one(customerServicePackageUsages, {
    fields: [appointments.id],
    references: [customerServicePackageUsages.appointmentId],
    relationName: "appointmentPackageAppointment",
  }),
  customerServicePackage: one(customerServicePackages, {
    fields: [appointments.customerServicePackageId],
    references: [customerServicePackages.id],
    relationName: "customerServicePackageAppointments",
  }),
}))

export type Appointments = typeof appointments.$inferSelect
export type NewAppointments = typeof appointments.$inferInsert
