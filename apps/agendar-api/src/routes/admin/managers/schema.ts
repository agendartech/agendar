import { and, eq } from "drizzle-orm"
import z from "zod"
import { admins } from "@/db/schema"

export const managerInput = z.object({
  name: z.string().trim().min(1, "Informe o nome.").max(100),
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
  password: z
    .string()
    .min(8, "A senha precisa ter pelo menos 8 caracteres.")
    .max(100),
})

export const managerParams = z.object({ id: z.string().uuid() })

export const EMAIL_IN_USE = "Já existe um acesso com esse e-mail."
export const MANAGER_NOT_FOUND = "Gestor não encontrado."

/** O filtro por papel impede alterar o administrador por estas rotas. */
export function managerById(id: string) {
  return and(eq(admins.id, id), eq(admins.role, "admin"))
}
