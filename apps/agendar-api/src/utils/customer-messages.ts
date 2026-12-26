import { and, eq } from "drizzle-orm"
import type { FastifyBaseLogger } from "fastify"
import { sendWhatsAppMessage } from "@/clients/zapi"
import { db } from "@/db"
import {
  appointments,
  type CustomerMessageKind,
  type Customers,
  customerMessages,
  customers,
  type Establishment,
  establishments,
} from "@/db/schema"
import { env } from "@/env"
import { isSignedValue, signValue } from "@/utils/secret-box"

/** Campos que o dono pode usar no texto, escritos como {cliente}. */
const COMMON_FIELDS = ["cliente", "loja", "link"]
const APPOINTMENT_FIELDS = [
  "cliente",
  "servico",
  "profissional",
  "data",
  "hora",
  "loja",
  "link",
]

export const DEFAULT_MESSAGES: Record<
  CustomerMessageKind,
  { enabled: boolean; fields: string[]; body: string }
> = {
  confirmation: {
    enabled: true,
    fields: APPOINTMENT_FIELDS,
    body: `✅ *Agendamento confirmado!*

Olá, {cliente}! Seu horário em *{loja}* está marcado:

💇 *Serviço:* {servico}
👤 *Profissional:* {profissional}
📅 *Data:* {data} às {hora}`,
  },
  reminder: {
    enabled: true,
    fields: APPOINTMENT_FIELDS,
    body: `⏰ *Lembrete do seu horário*

Olá, {cliente}! Seu atendimento é daqui a 1 hora:

📍 *{loja}*
💇 *Serviço:* {servico}
👤 *Profissional:* {profissional}
🕐 *Hoje às {hora}*

Até já!`,
  },
  cancellation: {
    enabled: true,
    fields: APPOINTMENT_FIELDS,
    body: `❌ *Horário cancelado*

Olá, {cliente}. Seu horário de *{servico}* em *{loja}*, dia {data} às {hora}, foi cancelado.

Para marcar outro horário: {link}`,
  },
  // Não é sobre um horário marcado: só sai se o dono ligar.
  birthday: {
    enabled: false,
    fields: COMMON_FIELDS,
    body: `🎉 *Feliz aniversário, {cliente}!*

A equipe de *{loja}* deseja um dia muito especial para você.

Que tal comemorar com um horário? {link}`,
  },
}

/** Campos escritos no texto que não existem para este tipo de mensagem. */
export function unknownFields(kind: CustomerMessageKind, body: string) {
  const used = [...body.matchAll(/\{([^{}]*)\}/g)].map(match => match[1])
  return used.filter(name => !DEFAULT_MESSAGES[kind].fields.includes(name))
}

function fillFields(body: string, values: Record<string, string>) {
  return body.replace(/\{(\w+)\}/g, (text, name) => values[name] ?? text)
}

type Shop = Pick<Establishment, "id" | "name" | "slug" | "phone">

const OPT_OUT_PURPOSE = "whatsapp-opt-out"
export const isOptOutSignature = (customerId: string, signature: string) =>
  isSignedValue(OPT_OUT_PURPOSE, customerId, signature)

const optOutPage = (shop: Shop) => `${env.FRONTEND_URL}/${shop.slug}/avisos`

function displayPhone(phone: string) {
  const digits = phone.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "")
  const match = digits.match(/^(\d{2})(\d{4,5})(\d{4})$/)
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : phone
}

/**
 * Final fixo de toda mensagem. Todas as lojas usam o mesmo número, o do
 * Agendar: sem isto o cliente não sabe quem escreveu nem onde responder.
 */
export function messageFooter(
  kind: CustomerMessageKind,
  shop: Shop,
  optOutUrl = optOutPage(shop)
) {
  const lines = [
    `_Mensagem automática de ${shop.name}, enviada pelo Agendar. Não responda por aqui._`,
  ]
  if (shop.phone)
    lines.push(`Fale com o estabelecimento: ${displayPhone(shop.phone)}`)
  if (kind === "confirmation" || kind === "birthday") {
    lines.push(`Não quer mais receber? ${optOutUrl}`)
  }
  return lines.join("\n")
}

/** Texto e situação de cada mensagem da loja, com o padrão onde não mudou. */
export async function getShopMessage(
  establishmentId: string,
  kind: CustomerMessageKind
) {
  const saved = await db.query.customerMessages.findFirst({
    where: and(
      eq(customerMessages.establishmentId, establishmentId),
      eq(customerMessages.kind, kind)
    ),
  })
  const standard = DEFAULT_MESSAGES[kind]
  return {
    enabled: saved?.enabled ?? standard.enabled,
    body: saved?.body ?? standard.body,
  }
}

async function sendCustomerMessage(input: {
  kind: CustomerMessageKind
  shop: Shop
  customer: Customers
  values?: Record<string, string>
}) {
  const { kind, shop, customer, values } = input
  if (customer.deletedAt || !customer.phoneNumber) return
  if (customer.whatsappOptOut === "all") return
  if (kind === "birthday" && customer.whatsappOptOut) return

  const message = await getShopMessage(shop.id, kind)
  if (!message.enabled) return

  const body = fillFields(message.body, {
    ...values,
    cliente: customer.name.trim().split(/\s+/)[0],
    loja: shop.name,
    link: `${env.FRONTEND_URL}/${shop.slug}`,
  })
  const footer = messageFooter(
    kind,
    shop,
    `${optOutPage(shop)}?c=${customer.id}&k=${signValue(OPT_OUT_PURPOSE, customer.id)}`
  )
  await sendWhatsAppMessage({
    phone: customer.phoneNumber,
    message: `${body}\n\n${footer}`,
  })
}

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
})
const hourFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
})

/** Mensagem sobre um agendamento. Nunca lança: só registra o erro no log. */
export async function sendAppointmentMessage(
  kind: Exclude<CustomerMessageKind, "birthday">,
  appointmentId: string,
  log: FastifyBaseLogger
) {
  if (!env.ZAPI) return
  try {
    const appointment = await db.query.appointments.findFirst({
      where: eq(appointments.id, appointmentId),
      with: { customer: true, employee: true, service: true },
    })
    if (!appointment) return
    const { customer, employee, service, startTime, status } = appointment
    // Cancelar um horário que já passou (cliente que faltou) não avisa.
    if (kind === "cancellation") {
      if (status !== "canceled" || startTime <= new Date()) return
    } else if (status !== "scheduled") return

    const shop = await db.query.establishments.findFirst({
      where: eq(establishments.id, appointment.establishmentId),
    })
    if (!shop) return

    await sendCustomerMessage({
      kind,
      shop,
      customer,
      values: {
        servico: service.name,
        profissional: employee.name,
        data: dateFormat.format(startTime),
        hora: hourFormat.format(startTime),
      },
    })
  } catch (err) {
    log.error(err, "Erro ao enviar WhatsApp ao cliente")
  }
}

/** Avisa os clientes dos horários que a loja cancelou. Nunca lança. */
export async function sendCancellationMessages(
  appointmentIds: string[],
  log: FastifyBaseLogger
) {
  for (const id of appointmentIds) {
    await sendAppointmentMessage("cancellation", id, log)
  }
}

/** Parabéns. Quem chama já marcou o cliente, para não repetir no ano. */
export async function sendBirthdayMessage(customerId: string) {
  const customer = await db.query.customers.findFirst({
    where: eq(customers.id, customerId),
  })
  if (!customer) return
  const shop = await db.query.establishments.findFirst({
    where: eq(establishments.id, customer.establishmentId),
  })
  if (!shop) return
  await sendCustomerMessage({ kind: "birthday", shop, customer })
}
