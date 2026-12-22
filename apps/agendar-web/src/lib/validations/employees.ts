import { z } from "zod"

export const employeeSchema = z.object({
  id: z.uuid(),
  name: z
    .string()
    .min(2, { message: "Nome deve ter no mínimo 2 caracteres" })
    .max(100, { message: "Nome deve ter no máximo 100 caracteres" }),
  email: z.email({ message: "E-mail inválido" }).optional(),
  active: z.boolean(),
  address: z.string().optional(),
  avatarUrl: z.string().optional(),
  phone: z
    .string()
    .regex(/^\(?\d{2}\)?\s?\d{4,5}-?\d{4}$/, {
      message: "Telefone inválido",
    })
    .optional(),
  biography: z
    .string()
    .max(500, { message: "Biografia deve ter no máximo 500 caracteres" })
    .optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, {
    message: "Selecione uma cor",
  }),
  /** Acessos extras liberados pelo dono (lib/employee-permissions.ts). */
  permissions: z.array(z.string()).optional(),
  /** Salário mensal em centavos; null = só comissão. */
  salary: z.string().nullish(),
  services: z.array(
    z.object({
      serviceId: z.string(),
      commission: z.string(),
      active: z.boolean(),
      serviceName: z.string(),
    })
  ),
})

export const createEmployeeSchema = employeeSchema
  .omit({
    id: true,
    services: true,
  })
  .extend({
    email: z.email({ message: "E-mail obrigatório" }),
    password: z
      .string()
      .min(8, {
        message: "A senha deve ter no mínimo 8 caracteres",
      })
      .max(100, {
        message: "A senha deve ter no máximo 100 caracteres",
      }),
  })

export const updateEmployeeSchema = employeeSchema.partial().extend({
  id: z.string().min(1, "ID obrigatório"),
  password: z
    .string()
    .min(8, {
      message: "A senha deve ter no mínimo 8 caracteres",
    })
    .max(100, {
      message: "A senha deve ter no máximo 100 caracteres",
    })
    .optional()
    .or(z.literal("")),
})

export const updateEmployeeServicesFormSchema = z.object({
  employeeId: z.string(),
  services: z.array(
    z.object({
      serviceId: z.string(),
      serviceName: z.string(),
      commission: z.string(),
      active: z.boolean(),
    })
  ),
})

export const updateEmployeeServicesSchema = z.object({
  services: z.array(
    z.object({
      serviceId: z.string(),
      commission: z.string(),
      active: z.boolean(),
    })
  ),
})

export type Employee = z.infer<typeof employeeSchema>
export type CreateEmployeeRequest = z.infer<typeof createEmployeeSchema>
export type UpdateEmployeeRequest = z.infer<typeof updateEmployeeSchema>

export type UpdateEmployeeServicesForm = z.infer<
  typeof updateEmployeeServicesFormSchema
>
export type UpdateEmployeeServicesRequest = z.infer<
  typeof updateEmployeeServicesSchema
>
