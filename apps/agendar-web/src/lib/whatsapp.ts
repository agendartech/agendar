/** Abre a conversa com o número; sem número, o WhatsApp pede o contato. */
export function whatsappLink(phone: string | null, message?: string) {
  const digits = (phone ?? "").replace(/\D/g, "")
  const full =
    !digits || (digits.startsWith("55") && digits.length > 11)
      ? digits
      : `55${digits}`
  const text = message ? `?text=${encodeURIComponent(message)}` : ""
  return `https://wa.me/${full}${text}`
}
