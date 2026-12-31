import z from "zod"

export const blockSchema = z.object({
  id: z.uuid(),
  endsAt: z.date(),
  startsAt: z.date(),
  reason: z.string(),
})

export const recurringBlockSchema = z.object({
  id: z.uuid(),
  weekday: z.number(),
  startTime: z.string(),
  endTime: z.string(),
  reason: z.string(),
})

export const createBlockSchema = blockSchema.omit({ id: true })
export const createRecurringBlockSchema = recurringBlockSchema.omit({
  id: true,
})

/**
 * Formulário do bloqueio pontual. O que fica em branco usa o padrão: horário
 * da loja no dia escolhido e fim no mesmo dia do início.
 */
export const blockFormSchema = z.object({
  startDay: z.date("Escolha o dia"),
  startTime: z.string().optional(),
  endDay: z.date().optional(),
  endTime: z.string().optional(),
  reason: z.string(),
})

/** Hora em branco usa a da loja no dia da semana escolhido. */
export const recurringBlockFormSchema = createRecurringBlockSchema.partial({
  startTime: true,
  endTime: true,
})

export type EmployeeRecurringBlock = z.infer<typeof recurringBlockSchema>
export type EmployeeBlock = z.infer<typeof blockSchema>

export type CreateEmployeeBlockRequest = z.infer<typeof createBlockSchema>
export type CreateEmployeeRecurringBlockRequest = z.infer<
  typeof createRecurringBlockSchema
>
