/**
 * Regras de devolução combinadas com o dono do Agendar, em centavos:
 * - em até 7 dias do pagamento, sem nada usado: devolve tudo;
 * - depois disso, ou com algo usado: devolve só a parte não usada.
 */

export const FULL_REFUND_DAYS = 7

const DAY_MS = 24 * 60 * 60 * 1000

const isRecent = (paidAt: Date, now: Date) =>
  now.getTime() - paidAt.getTime() <= FULL_REFUND_DAYS * DAY_MS

/** Pacote: cada sessão vale uma parte igual do que foi pago. */
export function packageRefundCents(input: {
  amountCents: number
  totalSessions: number
  unusedSessions: number
  paidAt: Date
  expiresAt: Date | null
  now: Date
}) {
  const { amountCents, totalSessions, unusedSessions, now } = input
  if (unusedSessions >= totalSessions && isRecent(input.paidAt, now)) {
    return amountCents
  }
  // Pacote vencido não tem mais saldo para devolver.
  if (input.expiresAt && input.expiresAt < now) return 0
  if (totalSessions <= 0) return 0
  return Math.floor((amountCents * Math.max(unusedSessions, 0)) / totalSessions)
}

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS

/**
 * Mensalidade: devolve os dias que faltam do mês pago. Quem já usou serviços
 * recebe no máximo o que sobra depois de descontar o preço avulso deles.
 */
export function clubRefundCents(input: {
  amountCents: number
  /** Soma do preço avulso dos serviços já feitos neste mês pago. */
  usedCents: number
  usedCount: number
  paidAt: Date
  periodStart: string
  periodEnd: string
  today: string
  now: Date
}) {
  const { amountCents, usedCents, usedCount, now } = input
  if (usedCount === 0 && isRecent(input.paidAt, now)) return amountCents
  const start = dayNumber(input.periodStart)
  const end = dayNumber(input.periodEnd)
  const total = end - start + 1
  const left = Math.min(total, Math.max(0, end - dayNumber(input.today)))
  const byDays = Math.floor((amountCents * left) / total)
  return Math.max(0, Math.min(byDays, amountCents - usedCents))
}
