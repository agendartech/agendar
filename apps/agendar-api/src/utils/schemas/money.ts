import z from "zod"

// Limite de decimal(10, 2) no banco: R$ 99.999.999,99.
const MAX_CENTS = 9_999_999_999

/** Valor em centavos ("1050" = R$ 10,50). */
export const moneySchema = z
  .string()
  .regex(/^\d+$/, "Valor em centavos, ex: 1050")
  .refine(value => Number(value) <= MAX_CENTS, "Valor muito alto")

/** Ausente = não muda; null ou "0" = sem valor. */
export const optionalMoneySchema = moneySchema.nullish()

/** Pagamento de um atendimento, em reais ("30.00"): zero ou mais. */
export const paymentAmountSchema = z
  .string()
  .regex(/^\d+(\.\d+)?$/, "O valor do pagamento não pode ser negativo")
