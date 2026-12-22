import { and, eq, isNull } from "drizzle-orm"
import type { db } from "@/db"
import { employeeSalaries, employees } from "@/db/schema"
import { addMonths, currentMonth } from "@/utils/months"

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/**
 * Encerra o salário vigente no mês passado. O que começou neste mês é
 * apagado, porque o mês atual deixa de contar.
 */
export async function closeEmployeeSalary(
  tx: Tx,
  employee: { id: string; name: string }
) {
  const month = currentMonth()
  // Guarda o nome atual: é o que aparece depois que o cadastro é excluído.
  await tx
    .update(employeeSalaries)
    .set({ employeeName: employee.name })
    .where(eq(employeeSalaries.employeeId, employee.id))

  const open = await tx.query.employeeSalaries.findFirst({
    where: and(
      eq(employeeSalaries.employeeId, employee.id),
      isNull(employeeSalaries.endMonth)
    ),
  })
  if (!open) return

  if (open.startMonth >= month) {
    await tx.delete(employeeSalaries).where(eq(employeeSalaries.id, open.id))
    return
  }
  await tx
    .update(employeeSalaries)
    .set({ endMonth: addMonths(month, -1) })
    .where(eq(employeeSalaries.id, open.id))
}

/**
 * Deixa o histórico igual ao cadastro a partir do mês atual, sem mexer nos
 * meses anteriores. Chamar depois de criar, editar, ativar ou desativar o
 * profissional. Desativado não conta na folha.
 */
export async function syncEmployeeSalary(tx: Tx, employeeId: string) {
  // Trava o profissional: dois salvamentos ao mesmo tempo não duplicam a
  // linha vigente.
  const [employee] = await tx
    .select()
    .from(employees)
    .where(eq(employees.id, employeeId))
    .for("update")
  if (!employee) return

  const salary = employee.active ? employee.salary : null
  const open = await tx.query.employeeSalaries.findFirst({
    where: and(
      eq(employeeSalaries.employeeId, employeeId),
      isNull(employeeSalaries.endMonth)
    ),
  })
  if ((open?.amount ?? null) === salary) return

  await closeEmployeeSalary(tx, employee)
  if (!salary) return
  await tx.insert(employeeSalaries).values({
    establishmentId: employee.establishmentId,
    employeeId,
    employeeName: employee.name,
    amount: salary,
    startMonth: currentMonth(),
  })
}
