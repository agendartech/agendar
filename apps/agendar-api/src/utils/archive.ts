import { and, eq, inArray, sql } from "drizzle-orm"
import {
  appointments,
  clubMemberships,
  clubPlanServices,
  customerLoyaltyPoints,
  customerServicePackages,
  customers,
  type Employees,
  employeeRecurringBlocks,
  employeeServices,
  employees,
  employeeTimeBlocks,
  loyaltyPointRules,
  loyaltyPrograms,
  onlineSubscriptions,
  packageItems,
  productSales,
  products,
  serviceCategories,
  services,
  serviceToCategories,
  webPushSubscriptions,
} from "@/db/schema"
import type { DbTransaction } from "@/utils/appointment-conflicts"
import { closeEmployeeSalary } from "@/utils/payroll"

/**
 * Excluir profissional ou serviço não apaga a linha: os atendimentos já
 * feitos apontam para ela, e a receita e as comissões sumiriam dos
 * relatórios. O que não é histórico é apagado, e os agendamentos em aberto
 * são cancelados: devolve os ids, para avisar os clientes.
 */
export async function archiveEmployee(tx: DbTransaction, employee: Employees) {
  const { id } = employee
  await closeEmployeeSalary(tx, employee)
  const canceled = await tx
    .update(appointments)
    .set({ status: "canceled" })
    .where(
      and(eq(appointments.employeeId, id), eq(appointments.status, "scheduled"))
    )
    .returning({ id: appointments.id })
  await tx.delete(employeeServices).where(eq(employeeServices.employeeId, id))
  await tx
    .delete(employeeTimeBlocks)
    .where(eq(employeeTimeBlocks.employeeId, id))
  await tx
    .delete(employeeRecurringBlocks)
    .where(eq(employeeRecurringBlocks.employeeId, id))
  await tx
    .delete(webPushSubscriptions)
    .where(eq(webPushSubscriptions.ownerId, id))
  // Só o nome fica. Sem email e senha, ele não entra mais e o email pode ser
  // usado em outro cadastro.
  await tx
    .update(employees)
    .set({
      deletedAt: new Date(),
      active: false,
      email: null,
      password: null,
      phone: null,
      address: null,
      avatarUrl: null,
      biography: null,
      salary: null,
      permissions: [],
    })
    .where(eq(employees.id, id))
  return canceled.map(appointment => appointment.id)
}

/** Ver `archiveEmployee`. Sai também de pacotes, clube e fidelidade. */
export async function archiveService(tx: DbTransaction, id: string) {
  const canceled = await tx
    .update(appointments)
    .set({ status: "canceled" })
    .where(
      and(eq(appointments.serviceId, id), eq(appointments.status, "scheduled"))
    )
    .returning({ id: appointments.id })
  await tx.delete(employeeServices).where(eq(employeeServices.serviceId, id))
  await tx.delete(serviceCategories).where(eq(serviceCategories.serviceId, id))
  await tx
    .delete(serviceToCategories)
    .where(eq(serviceToCategories.serviceId, id))
  await tx.delete(packageItems).where(eq(packageItems.serviceId, id))
  await tx.delete(clubPlanServices).where(eq(clubPlanServices.serviceId, id))
  await tx.delete(loyaltyPointRules).where(eq(loyaltyPointRules.serviceId, id))
  await tx
    .delete(loyaltyPrograms)
    .where(eq(loyaltyPrograms.serviceRewardId, id))
  await tx
    .update(services)
    .set({ deletedAt: new Date(), active: false })
    .where(eq(services.id, id))
  return canceled.map(appointment => appointment.id)
}

/**
 * Exclui o cliente: ficam só os atendimentos feitos e os pagamentos, sem
 * nenhum dado pessoal. O celular é liberado, então quem voltar a se
 * cadastrar começa do zero.
 */
export async function archiveCustomer(tx: DbTransaction, id: string) {
  await tx
    .update(appointments)
    .set({ status: "canceled" })
    .where(
      and(eq(appointments.customerId, id), eq(appointments.status, "scheduled"))
    )
  // A observação e o motivo são texto livre e podem citar o cliente.
  await tx
    .update(appointments)
    .set({ paymentNote: null, cancelReason: null })
    .where(eq(appointments.customerId, id))

  // Produto ainda não pago sai da comanda e volta para o estoque.
  const openSales = await tx
    .delete(productSales)
    .where(and(eq(productSales.customerId, id), eq(productSales.paid, false)))
    .returning()
  for (const sale of openSales) {
    if (!sale.productId || !sale.stockTaken) continue
    await tx
      .update(products)
      .set({ stock: sql`${products.stock} + ${sale.quantity}` })
      .where(eq(products.id, sale.productId))
  }

  // Assinatura, saldo de pacote e pontos acabam; o que já foi pago continua
  // em club_payments.
  // A cobrança no cartão também para (jobs/online-payments.ts conclui).
  await tx
    .update(onlineSubscriptions)
    .set({ status: "canceling" })
    .where(
      and(
        eq(onlineSubscriptions.customerId, id),
        inArray(onlineSubscriptions.status, ["pending", "authorized", "paused"])
      )
    )
  await tx.delete(clubMemberships).where(eq(clubMemberships.customerId, id))
  await tx
    .update(customerServicePackages)
    .set({ remainingSessions: 0 })
    .where(eq(customerServicePackages.customerId, id))
  await tx
    .delete(customerLoyaltyPoints)
    .where(eq(customerLoyaltyPoints.customerId, id))
  await tx
    .delete(webPushSubscriptions)
    .where(eq(webPushSubscriptions.ownerId, id))
  await tx
    .update(customers)
    .set({
      deletedAt: new Date(),
      name: "Cliente excluído",
      // O celular é obrigatório e único por loja.
      phoneNumber: `excluido-${id}`,
      birthDate: null,
      cpf: null,
      email: null,
      state: null,
      city: null,
      address: null,
      notes: null,
    })
    .where(eq(customers.id, id))
}
