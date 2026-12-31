/** Endereço oficial: o Google deve guardar só ele, não os de teste. */
const SITE_URL = "https://agendar.tec.br"

/** Diz ao Google qual é o endereço oficial da página. */
export function canonicalLink(path: string) {
  return { rel: "canonical", href: `${SITE_URL}${path}` }
}
