/** Meses são guardados como o dia 1: "2026-12-01". */

const spDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
})

/** Mês atual no fuso do salão. */
export function currentMonth(): string {
  return monthOf(spDay.format(new Date()))
}

export function monthOf(day: string): string {
  return `${day.slice(0, 7)}-01`
}

export function addMonths(month: string, count: number): string {
  const [year, monthNumber] = month.split("-").map(Number)
  return new Date(Date.UTC(year, monthNumber - 1 + count, 1))
    .toISOString()
    .slice(0, 10)
}

/**
 * Meses que o período toca e a fração de cada um que ele cobre: o mês
 * inteiro vale 1, e 10 dias de um mês de 30 valem 1/3.
 */
export function monthShares(startDate: string, endDate: string) {
  const shares: { month: string; share: number }[] = []
  for (
    let month = monthOf(startDate);
    month <= endDate;
    month = addMonths(month, 1)
  ) {
    const [year, monthNumber] = month.split("-").map(Number)
    const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
    const first =
      month === monthOf(startDate) ? Number(startDate.slice(8, 10)) : 1
    const last =
      month === monthOf(endDate) ? Number(endDate.slice(8, 10)) : days
    shares.push({ month, share: (last - first + 1) / days })
  }
  return shares
}
