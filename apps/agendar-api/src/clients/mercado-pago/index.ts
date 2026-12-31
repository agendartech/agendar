import { env } from "@/env"

/**
 * Cliente da API do Mercado Pago. Cada chamada usa o token da conta da loja
 * (OAuth), então o dinheiro entra e sai direto da conta dela.
 */

export class MercadoPagoError extends Error {
  constructor(
    readonly status: number,
    readonly body: string
  ) {
    super(`Mercado Pago respondeu ${status}`)
  }
}

export const mercadoPagoConfigured = () =>
  !!env.MERCADO_PAGO_CLIENT_ID && !!env.MERCADO_PAGO_CLIENT_SECRET

async function call<T>(
  path: string,
  options: {
    token?: string
    method?: "GET" | "POST" | "PUT"
    body?: unknown
    idempotencyKey?: string
  } = {}
): Promise<T> {
  const response = await fetch(`${env.MERCADO_PAGO_API_URL}${path}`, {
    method: options.method ?? "GET",
    signal: AbortSignal.timeout(15_000),
    headers: {
      "Content-Type": "application/json",
      ...(options.token && { Authorization: `Bearer ${options.token}` }),
      ...(options.idempotencyKey && {
        "X-Idempotency-Key": options.idempotencyKey,
      }),
    },
    ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
  })
  if (!response.ok) {
    throw new MercadoPagoError(response.status, await response.text())
  }
  return (await response.json()) as T
}

export function authorizationUrl(state: string, redirectUri: string) {
  const url = new URL("https://auth.mercadopago.com/authorization")
  url.search = new URLSearchParams({
    client_id: env.MERCADO_PAGO_CLIENT_ID ?? "",
    response_type: "code",
    platform_id: "mp",
    state,
    redirect_uri: redirectUri,
  }).toString()
  return url.toString()
}

export interface OAuthTokens {
  access_token: string
  refresh_token: string
  expires_in: number
  user_id: number
  live_mode?: boolean
}

const oauth = (grant: Record<string, string>) =>
  call<OAuthTokens>("/oauth/token", {
    method: "POST",
    body: {
      client_id: env.MERCADO_PAGO_CLIENT_ID,
      client_secret: env.MERCADO_PAGO_CLIENT_SECRET,
      ...(env.MERCADO_PAGO_TEST_MODE === "true" && { test_token: "true" }),
      ...grant,
    },
  })

export const exchangeCode = (code: string, redirectUri: string) =>
  oauth({ grant_type: "authorization_code", code, redirect_uri: redirectUri })

export const refreshTokens = (refreshToken: string) =>
  oauth({ grant_type: "refresh_token", refresh_token: refreshToken })

export const getAccountInfo = (token: string) =>
  call<{ nickname?: string; email?: string }>("/users/me", { token })

export interface Payment {
  id: number
  status: string
  external_reference: string | null
  collector_id?: number
  currency_id: string
  transaction_amount: number
  transaction_amount_refunded?: number
  payment_type_id: string
  date_approved: string | null
  transaction_details?: { net_received_amount?: number }
}

export const getPayment = (token: string, id: string) =>
  call<Payment>(`/v1/payments/${encodeURIComponent(id)}`, { token })

export async function findPayments(token: string, externalReference: string) {
  const query = new URLSearchParams({
    external_reference: externalReference,
    sort: "date_created",
    criteria: "desc",
  })
  const { results } = await call<{ results: Payment[] }>(
    `/v1/payments/search?${query}`,
    { token }
  )
  return results
}

export const refundPayment = (
  token: string,
  id: string,
  amount: number | undefined,
  idempotencyKey: string
) =>
  call<{ id: number; status: string; amount: number }>(
    `/v1/payments/${encodeURIComponent(id)}/refunds`,
    {
      token,
      method: "POST",
      body: amount === undefined ? {} : { amount },
      idempotencyKey,
    }
  )

const STATEMENT_MAX = 13

/**
 * Nome da loja na fatura do cartão: até 13 caracteres, sem acentos nem
 * símbolos e, quando dá, sem cortar palavra no meio.
 */
export function statementName(shopName: string) {
  const words = shopName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .toUpperCase()
    .split(" ")
  let name = words[0].slice(0, STATEMENT_MAX)
  for (const word of words.slice(1)) {
    if (`${name} ${word}`.length > STATEMENT_MAX) break
    name = `${name} ${word}`
  }
  return name
}

/** Página de pagamento (Checkout Pro) com Pix e cartão, sem boleto. */
export const createCheckout = (
  token: string,
  input: {
    reference: string
    title: string
    amount: number
    payerName: string
    shopName: string
    returnUrl: string
    expiresAt: Date
  }
) =>
  call<{ id: string; init_point: string; sandbox_init_point?: string }>(
    "/checkout/preferences",
    {
      token,
      method: "POST",
      idempotencyKey: input.reference,
      body: {
        items: [
          {
            id: input.reference,
            title: input.title,
            quantity: 1,
            currency_id: "BRL",
            unit_price: input.amount,
          },
        ],
        payer: { name: input.payerName },
        external_reference: input.reference,
        // Vazio (nome só com símbolos): vale o nome da conta da loja.
        statement_descriptor: statementName(input.shopName) || undefined,
        back_urls: {
          success: input.returnUrl,
          pending: input.returnUrl,
          failure: input.returnUrl,
        },
        // O Mercado Pago só aceita voltar sozinho para endereço https.
        ...(input.returnUrl.startsWith("https://") && {
          auto_return: "approved",
        }),
        payment_methods: {
          excluded_payment_types: [{ id: "ticket" }, { id: "atm" }],
        },
        expires: true,
        expiration_date_to: input.expiresAt.toISOString(),
        date_of_expiration: input.expiresAt.toISOString(),
      },
    }
  )

export interface Preapproval {
  id: string
  status: "pending" | "authorized" | "paused" | "cancelled"
  external_reference: string | null
  init_point: string
}

/** Cobrança mensal no cartão. O cliente informa o cartão no `init_point`. */
export const createPreapproval = (
  token: string,
  input: {
    reference: string
    reason: string
    amount: number
    payerEmail: string
    returnUrl: string
    startDate?: Date
  }
) =>
  call<Preapproval>("/preapproval", {
    token,
    method: "POST",
    idempotencyKey: input.reference,
    body: {
      reason: input.reason.slice(0, 60),
      external_reference: input.reference,
      payer_email: input.payerEmail,
      back_url: input.returnUrl,
      status: "pending",
      auto_recurring: {
        frequency: 1,
        frequency_type: "months",
        transaction_amount: input.amount,
        currency_id: "BRL",
        ...(input.startDate && { start_date: input.startDate.toISOString() }),
      },
    },
  })

export const getPreapproval = (token: string, id: string) =>
  call<Preapproval>(`/preapproval/${encodeURIComponent(id)}`, { token })

export const cancelPreapproval = (token: string, id: string) =>
  call<Preapproval>(`/preapproval/${encodeURIComponent(id)}`, {
    token,
    method: "PUT",
    body: { status: "cancelled" },
  })

export interface AuthorizedPayment {
  id: number
  preapproval_id: string
  payment?: { id?: number; status?: string }
}

export const getAuthorizedPayment = (token: string, id: string) =>
  call<AuthorizedPayment>(`/authorized_payments/${encodeURIComponent(id)}`, {
    token,
  })

/** Todas as cobranças de uma mensalidade automática. */
export async function listAuthorizedPayments(
  token: string,
  preapprovalId: string
) {
  const limit = 12
  const all: AuthorizedPayment[] = []
  for (let offset = 0; ; offset += limit) {
    const query = new URLSearchParams({
      preapproval_id: preapprovalId,
      limit: String(limit),
      offset: String(offset),
    })
    const page = await call<{
      results: AuthorizedPayment[]
      paging: { total: number }
    }>(`/authorized_payments/search?${query}`, { token })
    all.push(...page.results)
    if (page.results.length === 0 || all.length >= page.paging.total) return all
  }
}
