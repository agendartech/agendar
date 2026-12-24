import { and, eq, ne } from "drizzle-orm"
import type { FastifyBaseLogger } from "fastify"
import {
  getAccountInfo,
  MercadoPagoError,
  type OAuthTokens,
  refreshTokens,
} from "@/clients/mercado-pago"
import { db } from "@/db"
import { establishments, paymentAccounts } from "@/db/schema"
import { env } from "@/env"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { openSecret, sealSecret } from "@/utils/secret-box"
import { sendWebPush } from "@/utils/web-push"

// O token vale 180 dias: renova com folga.
const RENEW_BEFORE_MS = 30 * 24 * 60 * 60 * 1000

function tokenColumns(tokens: OAuthTokens) {
  return {
    accessToken: sealSecret(tokens.access_token),
    refreshToken: sealSecret(tokens.refresh_token),
    expiresAt: new Date(Date.now() + tokens.expires_in * 1000),
    needsReconnect: false,
  }
}

/** Guarda a conta que o dono acabou de autorizar. */
export async function savePaymentAccount(
  establishmentId: string,
  tokens: OAuthTokens
) {
  const mpUserId = String(tokens.user_id)
  const current = await db.query.paymentAccounts.findFirst({
    where: eq(paymentAccounts.establishmentId, establishmentId),
  })
  // Trocar de conta perderia o acesso às cobranças feitas na anterior.
  if (current && current.mpUserId !== mpUserId) {
    throw new BadRequestError(
      "Esta loja já está ligada a outra conta do Mercado Pago. Desconecte a atual antes de trocar."
    )
  }
  const info = await getAccountInfo(tokens.access_token).catch(() => null)
  const values = {
    mpUserId,
    ...tokenColumns(tokens),
    liveMode: tokens.live_mode ?? env.MERCADO_PAGO_TEST_MODE !== "true",
    label: info?.email ?? info?.nickname ?? null,
  }
  await db.transaction(async tx => {
    await tx
      .insert(paymentAccounts)
      .values({ establishmentId, ...values })
      .onConflictDoUpdate({
        target: paymentAccounts.establishmentId,
        set: values,
      })
    // Filiais na mesma conta usam sempre o token mais novo.
    await tx
      .update(paymentAccounts)
      .set(tokenColumns(tokens))
      .where(eq(paymentAccounts.mpUserId, mpUserId))
    if (!current) {
      await tx
        .update(establishments)
        .set({ onlinePaymentEnabled: true })
        .where(eq(establishments.id, establishmentId))
    }
  })
}

/** Renova o token, uma vez por conta mesmo com chamadas ao mesmo tempo. */
async function renew(establishmentId: string, staleToken: string) {
  return db.transaction(async tx => {
    const account = await tx.query.paymentAccounts.findFirst({
      where: eq(paymentAccounts.establishmentId, establishmentId),
    })
    if (!account) return null
    // Trava as filiais da mesma conta: o refresh token só serve uma vez.
    const [locked] = await tx
      .select()
      .from(paymentAccounts)
      .where(eq(paymentAccounts.mpUserId, account.mpUserId))
      .orderBy(paymentAccounts.establishmentId)
      .for("update")
    const current = openSecret(locked.accessToken)
    if (current !== staleToken) return current
    const tokens = await refreshTokens(openSecret(locked.refreshToken))
    await tx
      .update(paymentAccounts)
      .set(tokenColumns(tokens))
      .where(eq(paymentAccounts.mpUserId, account.mpUserId))
    return tokens.access_token
  })
}

async function markDisconnected(
  establishmentId: string,
  log: FastifyBaseLogger
) {
  const marked = await db
    .update(paymentAccounts)
    .set({ needsReconnect: true })
    .where(
      and(
        eq(paymentAccounts.establishmentId, establishmentId),
        ne(paymentAccounts.needsReconnect, true)
      )
    )
    .returning({ id: paymentAccounts.establishmentId })
  if (marked.length === 0) return
  await notifyOwner(
    establishmentId,
    {
      title: "Reconecte o Mercado Pago",
      body: "O Mercado Pago recusou o acesso da sua loja. Os pagamentos online estão parados até você conectar de novo.",
      tag: "mercado-pago-reconectar",
      path: "/app/store?tab=pagamentos",
    },
    log
  )
}

/** Aviso no celular do dono; ao tocar, abre os pagamentos nos relatórios. */
export async function notifyOwner(
  establishmentId: string,
  {
    path = "/app/dashboard?tab=online",
    ...message
  }: { title: string; body: string; tag: string; path?: string },
  log: FastifyBaseLogger
) {
  const establishment = await db.query.establishments.findFirst({
    where: eq(establishments.id, establishmentId),
    columns: { ownerId: true },
  })
  if (!establishment) return
  await sendWebPush(
    [{ type: "partner", id: establishment.ownerId }],
    { ...message, url: `${env.FRONTEND_URL}${path}` },
    log
  )
}

/**
 * Executa uma chamada com o token da loja. Token perto de vencer ou recusado
 * é renovado; se nem assim funcionar, a conta fica marcada para reconectar.
 */
export async function withAccount<T>(
  establishmentId: string,
  log: FastifyBaseLogger,
  run: (token: string, mpUserId: string) => Promise<T>
): Promise<T> {
  const account = await db.query.paymentAccounts.findFirst({
    where: eq(paymentAccounts.establishmentId, establishmentId),
  })
  if (!account) {
    throw new BadRequestError("A loja não está ligada ao Mercado Pago")
  }
  let token = openSecret(account.accessToken)
  if (account.expiresAt.getTime() - Date.now() < RENEW_BEFORE_MS) {
    try {
      token = (await renew(establishmentId, token)) ?? token
    } catch (err) {
      // Ainda pode valer: a chamada abaixo decide.
      log.warn(err, "Não foi possível renovar o token do Mercado Pago")
    }
  }
  try {
    return await run(token, account.mpUserId)
  } catch (err) {
    if (!(err instanceof MercadoPagoError) || err.status !== 401) throw err
  }
  let renewed: string | null = null
  try {
    renewed = await renew(establishmentId, token)
  } catch (err) {
    log.warn(err, "Mercado Pago recusou o acesso da loja")
    // Fora do ar não é acesso recusado.
    if (err instanceof MercadoPagoError && err.status < 500) {
      await markDisconnected(establishmentId, log)
    }
  }
  if (!renewed) {
    throw new BadRequestError(
      "O Mercado Pago recusou o acesso desta loja. O dono precisa conectar a conta de novo."
    )
  }
  return run(renewed, account.mpUserId)
}

/** Formas de pagamento que a loja oferece no link. */
export async function getPaymentOptions(establishmentId: string) {
  const [row] = await db
    .select({
      online: establishments.onlinePaymentEnabled,
      store: establishments.storePaymentEnabled,
      needsReconnect: paymentAccounts.needsReconnect,
    })
    .from(establishments)
    .leftJoin(
      paymentAccounts,
      eq(paymentAccounts.establishmentId, establishments.id)
    )
    .where(eq(establishments.id, establishmentId))
  const online = !!row?.online && row.needsReconnect === false
  // Sem o online funcionando, o cliente sempre pode pagar no salão.
  return { online, store: !online || !!row?.store }
}

/** A loja pode ter escolhido receber só online. */
export async function assertStorePayment(establishmentId: string) {
  const { store } = await getPaymentOptions(establishmentId)
  if (!store) {
    throw new BadRequestError("Esta loja recebe só pelo pagamento online")
  }
}
