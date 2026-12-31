/** UFs e regiões do Brasil, para agrupar relatórios por estado e região. */
export const BRAZIL_STATES = {
  AC: { name: "Acre", region: "Norte" },
  AL: { name: "Alagoas", region: "Nordeste" },
  AP: { name: "Amapá", region: "Norte" },
  AM: { name: "Amazonas", region: "Norte" },
  BA: { name: "Bahia", region: "Nordeste" },
  CE: { name: "Ceará", region: "Nordeste" },
  DF: { name: "Distrito Federal", region: "Centro-Oeste" },
  ES: { name: "Espírito Santo", region: "Sudeste" },
  GO: { name: "Goiás", region: "Centro-Oeste" },
  MA: { name: "Maranhão", region: "Nordeste" },
  MT: { name: "Mato Grosso", region: "Centro-Oeste" },
  MS: { name: "Mato Grosso do Sul", region: "Centro-Oeste" },
  MG: { name: "Minas Gerais", region: "Sudeste" },
  PA: { name: "Pará", region: "Norte" },
  PB: { name: "Paraíba", region: "Nordeste" },
  PR: { name: "Paraná", region: "Sul" },
  PE: { name: "Pernambuco", region: "Nordeste" },
  PI: { name: "Piauí", region: "Nordeste" },
  RJ: { name: "Rio de Janeiro", region: "Sudeste" },
  RN: { name: "Rio Grande do Norte", region: "Nordeste" },
  RS: { name: "Rio Grande do Sul", region: "Sul" },
  RO: { name: "Rondônia", region: "Norte" },
  RR: { name: "Roraima", region: "Norte" },
  SC: { name: "Santa Catarina", region: "Sul" },
  SP: { name: "São Paulo", region: "Sudeste" },
  SE: { name: "Sergipe", region: "Nordeste" },
  TO: { name: "Tocantins", region: "Norte" },
} as const

export type UF = keyof typeof BRAZIL_STATES

const plain = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()

const byName = new Map(
  Object.entries(BRAZIL_STATES).map(([uf, { name }]) => [plain(name), uf])
)

/** "es", "ES", "Espirito Santo" → "ES". Desconhecido → null. */
export function toUF(value: string | null | undefined): UF | null {
  if (!value) return null
  const upper = value.trim().toUpperCase()
  if (upper in BRAZIL_STATES) return upper as UF
  return (byName.get(plain(value)) as UF | undefined) ?? null
}

const LOWER_WORDS = new Set(["da", "de", "do", "das", "dos", "e"])

/** Cidade com grafia padronizada para agrupar ("vila velha " → "Vila Velha"). */
export function normalizeCity(value: string | null | undefined) {
  const city = (value ?? "").trim().replace(/\s+/g, " ")
  if (!city) return null
  return city
    .toLowerCase()
    .split(" ")
    .map((word, i) =>
      i > 0 && LOWER_WORDS.has(word)
        ? word
        : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(" ")
}
