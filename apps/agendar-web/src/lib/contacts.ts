/**
 * Leitura de contatos do celular para importar como clientes:
 * - Android (Chrome): Contact Picker API, várias escolhas de uma vez;
 * - qualquer celular: arquivo de contatos .vcf (vCard) exportado da agenda.
 */

export interface PhoneContact {
  name: string
  phoneNumber: string
}

/** Celular brasileiro só com dígitos (DDD + número), ou null se inválido. */
export function normalizeBrazilianPhone(raw: string) {
  let digits = raw.replace(/\D/g, "")
  // Número de outro país (+1, +351...) não é cliente daqui.
  if (/^\s*\+/.test(raw) && !digits.startsWith("55")) return null
  if (digits.startsWith("00")) digits = digits.slice(2)
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55"))
    digits = digits.slice(2)
  if (digits.startsWith("0")) digits = digits.slice(1)
  return digits.length === 10 || digits.length === 11 ? digits : null
}

type ContactsManager = {
  select: (
    properties: string[],
    options: { multiple: boolean }
  ) => Promise<{ name?: string[]; tel?: string[] }[]>
}

function contactsManager() {
  if (typeof navigator === "undefined") return null
  return (
    (navigator as unknown as { contacts?: ContactsManager }).contacts ?? null
  )
}

/** O navegador abre a agenda do celular (hoje só Chrome no Android). */
export function contactPickerSupported() {
  return !!contactsManager()
}

/** Melhor número do contato: celular (11 dígitos) antes de fixo. */
function bestPhone(phones: string[]) {
  const valid = phones
    .map(normalizeBrazilianPhone)
    .filter((phone): phone is string => !!phone)
  return valid.find(phone => phone.length === 11) ?? valid[0] ?? null
}

/** Abre a agenda do celular para escolher vários contatos. */
export async function pickPhoneContacts(): Promise<PhoneContact[]> {
  const manager = contactsManager()
  if (!manager) return []
  const picked = await manager.select(["name", "tel"], { multiple: true })
  return picked.flatMap(contact => {
    const phone = bestPhone(contact.tel ?? [])
    return phone
      ? [{ name: contact.name?.[0]?.trim() || "", phoneNumber: phone }]
      : []
  })
}

function decodeQuotedPrintable(value: string) {
  const bytes: number[] = []
  const text = value.replace(/=\r?\n/g, "")
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "=" && /^[0-9A-F]{2}$/i.test(text.slice(i + 1, i + 3))) {
      bytes.push(Number.parseInt(text.slice(i + 1, i + 3), 16))
      i += 2
    } else bytes.push(text.charCodeAt(i))
  }
  return new TextDecoder().decode(new Uint8Array(bytes))
}

function unescapeValue(value: string) {
  return value.replace(/\\([,;:\\])/g, "$1").replace(/\\n/gi, " ")
}

/**
 * Lê um arquivo .vcf (um ou vários vCards). Pega o nome (FN, ou N) e o
 * melhor número de cada contato; contatos sem número válido ficam de fora.
 */
export function parseVcf(text: string): PhoneContact[] {
  // Linhas dobradas (continuação começa com espaço ou tab) e soft breaks do
  // quoted-printable voltam a ser uma linha só.
  const lines = text
    .replace(/\r\n/g, "\n")
    .replace(/=\n/g, "")
    .replace(/\n[ \t]/g, "")
    .split("\n")

  const contacts: PhoneContact[] = []
  let name = ""
  let structuredName = ""
  let phones: string[] = []
  for (const line of lines) {
    const upper = line.toUpperCase()
    if (upper.startsWith("BEGIN:VCARD")) {
      name = ""
      structuredName = ""
      phones = []
      continue
    }
    if (upper.startsWith("END:VCARD")) {
      const phone = bestPhone(phones)
      if (phone)
        contacts.push({
          name: (name || structuredName).trim(),
          phoneNumber: phone,
        })
      continue
    }
    const colon = line.indexOf(":")
    if (colon < 0) continue
    const key = upper.slice(0, colon)
    let value = line.slice(colon + 1)
    if (key.includes("QUOTED-PRINTABLE")) value = decodeQuotedPrintable(value)
    const property = key.split(";")[0].replace(/^ITEM\d+\./, "")
    if (property === "FN") name = unescapeValue(value)
    else if (property === "N") {
      const [last = "", first = ""] = value.split(";")
      structuredName = unescapeValue(`${first} ${last}`)
    } else if (property === "TEL") phones.push(value)
  }
  return contacts
}

/** Junta listas e tira números repetidos (fica o primeiro). */
export function uniqueByPhone(contacts: PhoneContact[]) {
  const seen = new Set<string>()
  return contacts.filter(contact => {
    if (seen.has(contact.phoneNumber)) return false
    seen.add(contact.phoneNumber)
    return true
  })
}
