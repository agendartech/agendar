import { eq } from "drizzle-orm"
import { db } from "@/db"
import { employees, partners } from "@/db/schema"

/** Nome de quem está usando o sistema (dono ou profissional). */
export async function operatorName(partnerId: string, employeeId?: string) {
  if (employeeId) {
    const employee = await db.query.employees.findFirst({
      where: eq(employees.id, employeeId),
      columns: { name: true },
    })
    if (employee) return employee.name
  }
  const partner = await db.query.partners.findFirst({
    where: eq(partners.id, partnerId),
    columns: { name: true },
  })
  return partner?.name ?? "Dono"
}
