import { and, eq } from "drizzle-orm"
import {
  appointments,
  clubPlanServices,
  type Employees,
  employeeRecurringBlocks,
  employeeServices,
  employees,
  employeeTimeBlocks,
  loyaltyPointRules,
  loyaltyPrograms,
  packageItems,
  serviceCategories,
  services,
  serviceToCategories,
} from "@/db/schema"
import type { DbTransaction } from "@/utils/appointment-conflicts"
import { closeEmployeeSalary } from "@/utils/payroll"

/**
 * Excluir profissional ou serviço não apaga a linha: os atendimentos já
 * feitos apontam para ela, e a receita e as comissões sumiriam dos
 * relatórios. O que não é histórico é apagado, e os agendamentos em aberto
 * são cancelados.
 */
export async function archiveEmployee(tx: DbTransaction, employee: Employees) {
  const { id } = employee
  await closeEmployeeSalary(tx, employee)
  await tx
    .update(appointments)
    .set({ status: "canceled" })
    .where(
      and(eq(appointments.employeeId, id), eq(appointments.status, "scheduled"))
    )
  await tx.delete(employeeServices).where(eq(employeeServices.employeeId, id))
  await tx
    .delete(employeeTimeBlocks)
    .where(eq(employeeTimeBlocks.employeeId, id))
  await tx
    .delete(employeeRecurringBlocks)
    .where(eq(employeeRecurringBlocks.employeeId, id))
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
}

/** Ver `archiveEmployee`. Sai também de pacotes, clube e fidelidade. */
export async function archiveService(tx: DbTransaction, id: string) {
  await tx
    .update(appointments)
    .set({ status: "canceled" })
    .where(
      and(eq(appointments.serviceId, id), eq(appointments.status, "scheduled"))
    )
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
}
