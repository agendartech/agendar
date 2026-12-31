import { api } from "@/lib/api-client"

export type CustomerMessageKind =
  | "confirmation"
  | "reminder"
  | "cancellation"
  | "birthday"

export interface CustomerMessage {
  kind: CustomerMessageKind
  enabled: boolean
  body: string
  defaultBody: string
  /** Campos aceitos no texto, escritos como {cliente}. */
  fields: string[]
  /** Final fixo, igual para todas as lojas. */
  footer: string
}

export interface CustomerMessages {
  /** "off": sem as chaves. "disconnected": número fora do ar na Z-API. */
  status: "on" | "off" | "disconnected"
  messages: CustomerMessage[]
}

export async function getCustomerMessages() {
  const response = await api.get<CustomerMessages>("/customer-messages")
  return response.data
}

export async function updateCustomerMessage(input: {
  kind: CustomerMessageKind
  enabled: boolean
  body: string
}) {
  const { kind, ...body } = input
  await api.put(`/customer-messages/${kind}`, body)
}

/** O que o cliente deixou de receber. Null = recebe tudo. */
export type WhatsAppOptOut = "birthday" | "all" | null

/** Código que vem no link da mensagem. */
interface PreferencesLink {
  slug: string
  c: string
  k: string
}

export async function getWhatsAppPreferences({ slug, c, k }: PreferencesLink) {
  const response = await api.get<{ shopName: string; optOut: WhatsAppOptOut }>(
    `/public/${slug}/whatsapp-preferences`,
    { params: { c, k } }
  )
  return response.data
}

export async function updateWhatsAppPreferences({
  slug,
  ...body
}: PreferencesLink & { optOut: WhatsAppOptOut }) {
  await api.put(`/public/${slug}/whatsapp-preferences`, body)
}
