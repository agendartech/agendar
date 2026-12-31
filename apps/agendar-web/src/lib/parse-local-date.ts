import { format, isValid, parseISO } from "date-fns"
import { createParser } from "nuqs"

/**
 * Dia na URL ("2026-12-01") lido no fuso do aparelho. O parseAsIsoDate do
 * nuqs lê em UTC, e no Brasil o dia 1 vira o último dia do mês anterior.
 */
export const parseAsLocalDate = createParser({
  parse: value => {
    const date = parseISO(value.slice(0, 10))
    return isValid(date) ? date : null
  },
  serialize: (date: Date) => format(date, "yyyy-MM-dd"),
  eq: (a, b) => a.getTime() === b.getTime(),
})
