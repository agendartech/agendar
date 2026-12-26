import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm"
import type { FastifyBaseLogger } from "fastify"
import {
  cancelPreapproval,
  createCheckout,
  createPreapproval,
  findPayments,
  getPayment,
  getPreapproval,
  listAuthorizedPayments,
  MercadoPagoError,
  type Payment,
  refundPayment,
} from "@/clients/mercado-pago"
import { sendWhatsAppMessage } from "@/clients/zapi"
import { db } from "@/db"
import {
  appointments,
  clubMemberships,
  clubPayments,
  clubPlanServices,
  clubPlans,
  customerServicePackages,
  customers,
  establishments,
  type OnlinePayment,
  type OnlineSubscription,
  onlinePayments,
  onlineSubscriptions,
  packageItems,
  packages,
  services,
} from "@/db/schema"
import { env } from "@/env"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { addDays, registerClubPayment } from "@/routes/club"
import type { DbTransaction } from "@/utils/appointment-conflicts"
import { payPackagePurchaseIn } from "@/utils/package-purchase"
import {
  getPaymentOptions,
  notifyOwner,
  withAccount,
} from "@/utils/payment-account"
import { clubRefundCents, packageRefundCents } from "@/utils/refund-rules"
import { signValue } from "@/utils/secret-box"
import { sendWebPush } from "@/utils/web-push"

/**
 * Pagamento online de pacotes e assinaturas. O cliente paga na página do
 * Mercado Pago, na conta da própria loja, e o pacote ou a mensalidade só é
 * criado aqui depois do pagamento aprovado. Nada é aceito pela palavra de
 * quem chama: o estado vem sempre de uma consulta ao Mercado Pago.
 */

/** Tempo que o cliente tem para pagar pela mesma página. */
const CHECKOUT_TTL_MS = 24 * 60 * 60 * 1000
/** Reaproveita a página aberta se ainda sobra tempo de pagar. */
const CHECKOUT_REUSE_MS = 20 * 60 * 60 * 1000

const cents = (reais: string | number | null | undefined) =>
  Math.round(Number(reais ?? 0) * 100)
const reais = (value: number) => (value / 100).toFixed(2)

const dayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
})
/** Dia no horário de Brasília, "YYYY-MM-DD". */
export const saoPauloDay = (date = new Date()) => dayFormat.format(date)

const KEY_PURPOSE = "online-payment"

/** Link do cliente para acompanhar e cancelar o que comprou online. */
export function customerPaymentUrl(slug: string, id: string) {
  const query = new URLSearchParams({
    pagamento: id,
    chave: signValue(KEY_PURPOSE, id),
  })
  return `${env.FRONTEND_URL}/${slug}?${query}`
}
export { KEY_PURPOSE as PAYMENT_KEY_PURPOSE }

interface Shop {
  id: string
  name: string
  slug: string
}

/** Assinatura do cliente em andamento (pendente ou ativa). */
async function findLiveMembership(
  executor: typeof db | DbTransaction,
  establishmentId: string,
  customerId: string
) {
  return executor.query.clubMemberships.findFirst({
    where: and(
      eq(clubMemberships.establishmentId, establishmentId),
      eq(clubMemberships.customerId, customerId),
      inArray(clubMemberships.status, ["pending", "active"])
    ),
    orderBy: desc(clubMemberships.createdAt),
  })
}

async function requireOnline(establishmentId: string) {
  const options = await getPaymentOptions(establishmentId)
  if (!options.online) {
    throw new BadRequestError("Esta loja não está recebendo pagamento online")
  }
}

/** Plano que o cliente pode pagar agora: novo, pendente ou renovação. */
async function getPayablePlan(shop: Shop, customerId: string, planId: string) {
  const [establishment, plan, membership] = await Promise.all([
    db.query.establishments.findFirst({
      where: eq(establishments.id, shop.id),
      columns: { clubEnabled: true },
    }),
    db.query.clubPlans.findFirst({
      where: and(
        eq(clubPlans.id, planId),
        eq(clubPlans.establishmentId, shop.id)
      ),
    }),
    findLiveMembership(db, shop.id, customerId),
  ])
  if (!establishment?.clubEnabled) {
    throw new BadRequestError("Esta loja não está com assinaturas abertas")
  }
  const renewing = membership?.planId === planId
  // Quem já assina pode renovar mesmo que o plano tenha saído do link.
  if (!plan || (!plan.active && !renewing)) {
    throw new BadRequestError("Plano não encontrado")
  }
  if (membership?.status === "active" && !renewing) {
    throw new BadRequestError("Você já tem outra assinatura nesta loja")
  }
  const automatic = await db.query.onlineSubscriptions.findFirst({
    where: and(
      eq(onlineSubscriptions.establishmentId, shop.id),
      eq(onlineSubscriptions.customerId, customerId),
      eq(onlineSubscriptions.status, "authorized")
    ),
    columns: { id: true },
  })
  if (automatic) {
    throw new BadRequestError(
      "Sua mensalidade já é cobrada no cartão automaticamente"
    )
  }
  return { plan, membership }
}

/** Abre a página para pagar um pacote ou uma mensalidade (Pix ou cartão). */
export async function startCheckout(
  input: {
    shop: Shop
    customer: { id: string; name: string }
    item:
      | { kind: "package"; packageId: string }
      | { kind: "club"; planId: string }
  },
  log: FastifyBaseLogger
) {
  const { shop, customer, item } = input
  await requireOnline(shop.id)

  let target: {
    description: string
    amount: string
    purchaseId?: string
    membershipId?: string
  }
  if (item.kind === "package") {
    target = await getPayablePackage(shop, customer.id, item.packageId)
  } else {
    const { plan, membership } = await getPayablePlan(
      shop,
      customer.id,
      item.planId
    )
    target = {
      description: plan.name,
      amount: plan.price,
      membershipId: membership?.id,
    }
  }
  if (cents(target.amount) <= 0) {
    throw new BadRequestError("Este plano não tem valor para pagar online")
  }

  const open = await db.query.onlinePayments.findFirst({
    where: and(
      eq(onlinePayments.establishmentId, shop.id),
      eq(onlinePayments.customerId, customer.id),
      item.kind === "package"
        ? eq(onlinePayments.packageId, item.packageId)
        : eq(onlinePayments.planId, item.planId),
      target.purchaseId
        ? eq(onlinePayments.purchaseId, target.purchaseId)
        : isNull(onlinePayments.purchaseId),
      target.membershipId
        ? eq(onlinePayments.membershipId, target.membershipId)
        : isNull(onlinePayments.membershipId),
      eq(onlinePayments.status, "pending"),
      eq(onlinePayments.amount, target.amount),
      isNull(onlinePayments.subscriptionId),
      isNotNull(onlinePayments.checkoutUrl),
      gt(onlinePayments.createdAt, new Date(Date.now() - CHECKOUT_REUSE_MS))
    ),
  })
  if (open?.checkoutUrl) return { id: open.id, url: open.checkoutUrl }

  const [order] = await db
    .insert(onlinePayments)
    .values({
      establishmentId: shop.id,
      customerId: customer.id,
      kind: item.kind,
      packageId: item.kind === "package" ? item.packageId : null,
      planId: item.kind === "club" ? item.planId : null,
      ...target,
    })
    .returning()
  try {
    const url = await withAccount(shop.id, log, async token => {
      const checkout = await createCheckout(token, {
        reference: order.id,
        title:
          item.kind === "package"
            ? `Pacote ${target.description}`
            : `Assinatura ${target.description}`,
        amount: Number(target.amount),
        payerName: customer.name,
        shopName: shop.name,
        returnUrl: customerPaymentUrl(shop.slug, order.id),
        expiresAt: new Date(Date.now() + CHECKOUT_TTL_MS),
      })
      return checkout.init_point
    })
    await db
      .update(onlinePayments)
      .set({ checkoutUrl: url })
      .where(eq(onlinePayments.id, order.id))
    return { id: order.id, url }
  } catch (err) {
    await db.delete(onlinePayments).where(eq(onlinePayments.id, order.id))
    throw friendly(err, log)
  }
}

async function getPayablePackage(
  shop: Shop,
  customerId: string,
  packageId: string
) {
  const [establishment, pack, pending] = await Promise.all([
    db.query.establishments.findFirst({
      where: eq(establishments.id, shop.id),
      columns: { packagesEnabled: true },
    }),
    db.query.packages.findFirst({
      where: and(
        eq(packages.id, packageId),
        eq(packages.establishmentId, shop.id)
      ),
      with: { packageItems: true },
    }),
    db.query.customerServicePackages.findFirst({
      where: and(
        eq(customerServicePackages.customerId, customerId),
        eq(customerServicePackages.servicePackageId, packageId),
        eq(customerServicePackages.paid, false),
        gt(customerServicePackages.remainingSessions, 0)
      ),
      columns: { id: true },
    }),
  ])
  if (!establishment?.packagesEnabled) {
    throw new BadRequestError("Esta loja não está vendendo pacotes")
  }
  if (!pack || (!pack.active && !pending)) {
    throw new BadRequestError("Pacote não encontrado")
  }
  if (pack.packageItems.length === 0) {
    throw new BadRequestError("Pacote sem serviços")
  }
  return {
    description: pack.name,
    amount: pack.price,
    purchaseId: pending?.id,
  }
}

/** Abre a página para autorizar a mensalidade automática no cartão. */
export async function startAutoRenewal(
  input: {
    shop: Shop
    customer: { id: string; name: string }
    planId: string
    email: string
  },
  log: FastifyBaseLogger
) {
  const { shop, customer, planId } = input
  await requireOnline(shop.id)
  const { plan, membership } = await getPayablePlan(shop, customer.id, planId)
  if (cents(plan.price) <= 0) {
    throw new BadRequestError("Este plano não tem valor para pagar online")
  }

  // Autorização começada e não terminada: fecha antes de abrir outra, para o
  // cliente nunca ter duas cobranças.
  const unfinished = await db
    .update(onlineSubscriptions)
    .set({ status: "canceling" })
    .where(
      and(
        eq(onlineSubscriptions.establishmentId, shop.id),
        eq(onlineSubscriptions.customerId, customer.id),
        inArray(onlineSubscriptions.status, ["pending", "paused"])
      )
    )
    .returning()
  for (const subscription of unfinished) {
    await settleCancellation(subscription, log)
  }

  // Já pago até uma data: a primeira cobrança fica para o dia seguinte.
  const today = saoPauloDay()
  const paidUntil =
    membership?.status === "active" &&
    membership.paidUntil &&
    membership.paidUntil >= today
      ? membership.paidUntil
      : null

  const [subscription] = await db
    .insert(onlineSubscriptions)
    .values({
      establishmentId: shop.id,
      customerId: customer.id,
      planId,
      amount: plan.price,
    })
    .returning()
  try {
    const created = await withAccount(shop.id, log, token =>
      createPreapproval(token, {
        reference: subscription.id,
        reason: `Assinatura ${plan.name}`,
        amount: Number(plan.price),
        payerEmail: input.email,
        returnUrl: customerPaymentUrl(shop.slug, subscription.id),
        ...(paidUntil && {
          startDate: new Date(`${addDays(paidUntil, 1)}T12:00:00Z`),
        }),
      })
    )
    await db
      .update(onlineSubscriptions)
      .set({ mpPreapprovalId: created.id, checkoutUrl: created.init_point })
      .where(eq(onlineSubscriptions.id, subscription.id))
    return { id: subscription.id, url: created.init_point }
  } catch (err) {
    await db
      .delete(onlineSubscriptions)
      .where(eq(onlineSubscriptions.id, subscription.id))
    throw friendly(err, log)
  }
}

function friendly(err: unknown, log: FastifyBaseLogger) {
  if (!(err instanceof MercadoPagoError)) return err
  log.error({ status: err.status, body: err.body }, "Erro do Mercado Pago")
  return new BadRequestError(
    "O Mercado Pago não conseguiu abrir o pagamento agora. Tente de novo em alguns minutos."
  )
}

const PAYMENT_TYPES: Record<
  string,
  NonNullable<OnlinePayment["paymentType"]>
> = {
  bank_transfer: "pix",
  credit_card: "credit_card",
  debit_card: "debit_card",
  prepaid_card: "debit_card",
}

/** Aplica o estado de um pagamento, lido do Mercado Pago, ao pedido. */
/** O que dizer ao cliente enquanto o pagamento não foi aprovado. */
const ATTEMPTS: Record<string, "waiting" | "review" | "refused"> = {
  // Pix gerado e ainda não pago.
  pending: "waiting",
  // Cartão em análise.
  in_process: "review",
  authorized: "review",
  rejected: "refused",
  cancelled: "refused",
}

export async function applyPayment(
  orderId: string,
  payment: Payment,
  mpUserId: string,
  log: FastifyBaseLogger
) {
  // Só vale dinheiro que entrou na conta desta loja.
  if (
    payment.collector_id !== undefined &&
    String(payment.collector_id) !== mpUserId
  ) {
    log.warn({ orderId }, "Pagamento de outra conta ignorado")
    return
  }
  const mpPaymentId = String(payment.id)
  const refunded =
    payment.status === "charged_back"
      ? payment.transaction_amount
      : (payment.transaction_amount_refunded ?? 0)

  const result = await db.transaction(async tx => {
    const [order] = await tx
      .select()
      .from(onlinePayments)
      .where(eq(onlinePayments.id, orderId))
      .for("update")
    if (!order) return null
    if (order.status === "approved") {
      if (order.mpPaymentId === mpPaymentId) return { type: "known" as const }
      // A mesma página foi paga duas vezes.
      return payment.status === "approved"
        ? { type: "duplicate" as const }
        : null
    }
    if (payment.status !== "approved") {
      await tx
        .update(onlinePayments)
        .set({ attempt: ATTEMPTS[payment.status] ?? null })
        .where(eq(onlinePayments.id, order.id))
      return null
    }

    const paidAt = payment.date_approved
      ? new Date(payment.date_approved)
      : new Date()
    const paid = {
      status: "approved" as const,
      attempt: null,
      mpPaymentId,
      paidAt,
      amount: reais(cents(payment.transaction_amount)),
      netAmount:
        payment.transaction_details?.net_received_amount === undefined
          ? null
          : reais(cents(payment.transaction_details.net_received_amount)),
      paymentType: PAYMENT_TYPES[payment.payment_type_id] ?? ("other" as const),
    }
    const rightAmount =
      payment.currency_id === "BRL" &&
      cents(payment.transaction_amount) === cents(order.amount)
    const activation = rightAmount
      ? await activate(tx, { ...order, ...paid })
      : null
    const [updated] = await tx
      .update(onlinePayments)
      .set({
        ...paid,
        ...(activation
          ? { ...activation, activated: true }
          : { refundAmount: paid.amount, refundStatus: "pending" as const }),
      })
      .where(eq(onlinePayments.id, order.id))
      .returning()
    return {
      type: activation ? ("activated" as const) : ("rejected" as const),
      order: updated,
    }
  })

  if (!result) return
  if (result.type === "duplicate") {
    await refundDuplicate(orderId, mpPaymentId, log)
    return
  }
  if (result.type === "activated") await notifyPaid(result.order, log)
  if (result.type === "rejected") {
    log.warn({ orderId }, "Pagamento sem uso possível: devolvendo")
    await settleRefund(result.order.id, log)
    return
  }
  // Devolução ou contestação feita direto no Mercado Pago.
  if (refunded > 0) await recordRefund(orderId, cents(refunded), log)
}

/**
 * Cria (ou ativa) o que foi pago. Null quando não há o que ativar, e o
 * dinheiro volta: cliente excluído, pacote já pago no salão, outra assinatura
 * ativa ou cobrança depois do cancelamento.
 */
async function activate(tx: DbTransaction, order: OnlinePayment) {
  const [customer] = await tx
    .select({ id: customers.id, deletedAt: customers.deletedAt })
    .from(customers)
    .where(eq(customers.id, order.customerId))
    .for("update")
  if (!customer || customer.deletedAt) return null
  const date = saoPauloDay(order.paidAt ?? new Date())
  const payment = {
    establishmentId: order.establishmentId,
    paymentType: order.paymentType ?? ("other" as const),
    date,
    online: { amount: order.amount },
  }

  if (order.kind === "package") {
    const purchaseId = await findOrCreatePurchase(tx, order)
    if (!purchaseId) return null
    await payPackagePurchaseIn(tx, { ...payment, purchaseId })
    return { purchaseId }
  }

  if (!order.planId) return null
  const subscription = order.subscriptionId
    ? await tx.query.onlineSubscriptions.findFirst({
        where: eq(onlineSubscriptions.id, order.subscriptionId),
      })
    : null
  if (
    subscription &&
    (subscription.status === "canceling" || subscription.status === "canceled")
  ) {
    return null
  }
  let membership = await findLiveMembership(
    tx,
    order.establishmentId,
    order.customerId
  )
  if (membership && membership.planId !== order.planId) {
    if (membership.status === "active") return null
    // Tinha escolhido outro plano e não pagou: vale o que foi pago agora.
    await tx
      .update(clubMemberships)
      .set({ status: "canceled" })
      .where(eq(clubMemberships.id, membership.id))
    membership = undefined
  }
  if (membership && !order.subscriptionId) {
    // O salão recebeu a mesma mensalidade enquanto o cliente pagava.
    const paidAtStore = await tx.query.clubPayments.findFirst({
      where: and(
        eq(clubPayments.membershipId, membership.id),
        eq(clubPayments.online, false),
        sql`${clubPayments.createdAt} > ${order.createdAt.toISOString()}::timestamptz at time zone current_setting('TimeZone')`
      ),
      columns: { id: true },
    })
    if (paidAtStore) return null
  }
  if (!membership) {
    ;[membership] = await tx
      .insert(clubMemberships)
      .values({
        establishmentId: order.establishmentId,
        customerId: order.customerId,
        planId: order.planId,
        status: "pending",
      })
      .returning()
  }
  const period = await registerClubPayment(tx, {
    ...payment,
    membershipId: membership.id,
  })
  if (subscription) {
    await tx
      .update(onlineSubscriptions)
      .set({ membershipId: membership.id })
      .where(eq(onlineSubscriptions.id, subscription.id))
    await tx
      .update(clubMemberships)
      .set({ autoRenew: true })
      .where(eq(clubMemberships.id, membership.id))
  }
  return { membershipId: membership.id, ...period }
}

/** Compra que este pagamento quita; null se ela já foi paga no salão. */
async function findOrCreatePurchase(tx: DbTransaction, order: OnlinePayment) {
  if (order.purchaseId) {
    const chosen = await tx.query.customerServicePackages.findFirst({
      where: eq(customerServicePackages.id, order.purchaseId),
      columns: { id: true, paid: true },
    })
    if (chosen) return chosen.paid ? null : chosen.id
  }
  if (!order.packageId) return null
  const pending = await tx.query.customerServicePackages.findFirst({
    where: and(
      eq(customerServicePackages.customerId, order.customerId),
      eq(customerServicePackages.servicePackageId, order.packageId),
      eq(customerServicePackages.paid, false),
      gt(customerServicePackages.remainingSessions, 0)
    ),
    columns: { id: true },
  })
  if (pending) return pending.id
  const items = await tx
    .select({ quantity: packageItems.quantity })
    .from(packageItems)
    .where(eq(packageItems.packageId, order.packageId))
  const totalSessions = items.reduce((sum, item) => sum + item.quantity, 0)
  if (totalSessions === 0) return null
  const [created] = await tx
    .insert(customerServicePackages)
    .values({
      customerId: order.customerId,
      servicePackageId: order.packageId,
      totalSessions,
      remainingSessions: totalSessions,
      paid: false,
    })
    .returning({ id: customerServicePackages.id })
  return created.id
}

async function refundDuplicate(
  orderId: string,
  mpPaymentId: string,
  log: FastifyBaseLogger
) {
  const order = await db.query.onlinePayments.findFirst({
    where: eq(onlinePayments.id, orderId),
  })
  if (!order) return
  try {
    await withAccount(order.establishmentId, log, token =>
      refundPayment(token, mpPaymentId, undefined, `duplicado-${mpPaymentId}`)
    )
  } catch (err) {
    log.error(err, "Erro ao devolver pagamento em dobro")
    await notifyOwner(
      order.establishmentId,
      {
        title: "Devolva um pagamento em dobro",
        body: `Um cliente pagou duas vezes "${order.description}" e a devolução automática falhou. Devolva um deles no Mercado Pago (operação ${mpPaymentId}).`,
        tag: `pagamento-duplicado-${mpPaymentId}`,
      },
      log
    )
  }
}

async function notifyPaid(order: OnlinePayment, log: FastifyBaseLogger) {
  try {
    const [customer, establishment] = await Promise.all([
      db.query.customers.findFirst({
        where: eq(customers.id, order.customerId),
      }),
      db.query.establishments.findFirst({
        where: eq(establishments.id, order.establishmentId),
        columns: { name: true, slug: true },
      }),
    ])
    if (!customer || !establishment) return
    const item =
      order.kind === "package"
        ? `Pacote ${order.description}`
        : `Assinatura ${order.description}`
    const value = Number(order.amount).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    })
    const url = customerPaymentUrl(
      establishment.slug,
      order.subscriptionId ?? order.id
    )
    await Promise.all([
      notifyOwner(
        order.establishmentId,
        {
          title: "Pagamento online recebido",
          body: `${customer.name} pagou ${value}: ${item}.`,
          tag: `pagamento-${order.id}`,
        },
        log
      ),
      sendWebPush(
        [{ type: "customer", id: customer.id }],
        {
          title: "Pagamento confirmado",
          body: `${item} em ${establishment.name}. Já pode agendar!`,
          url,
          tag: `pagamento-${order.id}`,
        },
        log
      ),
      customer.whatsappOptOut !== "all" &&
        sendWhatsAppMessage({
          phone: customer.phoneNumber,
          message: `✅ *Pagamento confirmado*

Olá, ${customer.name}! Recebemos ${value} em *${establishment.name}*.
${item} está ativo e você já pode agendar.

Para acompanhar ou cancelar: ${url}

_Mensagem automática - Agendar_`,
        }),
    ])
  } catch (err) {
    log.error(err, "Erro ao avisar pagamento online")
  }
}

/** Procura no Mercado Pago o pagamento de um pedido ainda pendente. */
export async function syncOrder(order: OnlinePayment, log: FastifyBaseLogger) {
  await db
    .update(onlinePayments)
    .set({ lastCheckedAt: new Date() })
    .where(eq(onlinePayments.id, order.id))
  await withAccount(order.establishmentId, log, async (token, mpUserId) => {
    const mpPaymentId = order.mpPaymentId
    const found = mpPaymentId
      ? [await getPayment(token, mpPaymentId)]
      : // Da mais antiga para a mais nova: vale a última tentativa.
        (await findPayments(token, order.id)).reverse()
    for (const payment of found) {
      await applyPayment(order.id, payment, mpUserId, log)
    }
  })
}

/** Atualiza a mensalidade automática e lança as cobranças novas. */
export async function syncSubscription(
  subscriptionId: string,
  log: FastifyBaseLogger
) {
  const [subscription] = await db
    .update(onlineSubscriptions)
    .set({ lastCheckedAt: new Date() })
    .where(eq(onlineSubscriptions.id, subscriptionId))
    .returning()
  const preapprovalId = subscription?.mpPreapprovalId
  if (!preapprovalId) return
  await withAccount(
    subscription.establishmentId,
    log,
    async (token, mpUserId) => {
      const preapproval = await getPreapproval(token, preapprovalId)
      await applyPreapprovalStatus(
        subscriptionId,
        preapproval.status === "cancelled" ? "canceled" : preapproval.status
      )
      for (const charge of await listAuthorizedPayments(token, preapprovalId)) {
        const mpPaymentId = charge.payment?.id
        if (!mpPaymentId) continue
        await syncCharge(
          token,
          mpUserId,
          subscription,
          String(mpPaymentId),
          charge.payment?.status,
          log
        )
      }
    }
  )
}

async function applyPreapprovalStatus(
  subscriptionId: string,
  status: "pending" | "authorized" | "paused" | "canceled"
) {
  await db.transaction(async tx => {
    const [current] = await tx
      .select()
      .from(onlineSubscriptions)
      .where(eq(onlineSubscriptions.id, subscriptionId))
      .for("update")
    // Cancelada aqui não volta, mesmo que o Mercado Pago ainda não saiba.
    if (!current || current.status === "canceled") return
    if (current.status === "canceling" && status !== "canceled") return
    let membershipId = current.membershipId
    if (status === "authorized" && !membershipId) {
      const membership = await findLiveMembership(
        tx,
        current.establishmentId,
        current.customerId
      )
      // Renovação automática de quem já está com o mês pago.
      if (
        membership?.status === "active" &&
        membership.planId === current.planId
      ) {
        membershipId = membership.id
      }
    }
    await tx
      .update(onlineSubscriptions)
      .set({ status, membershipId })
      .where(eq(onlineSubscriptions.id, subscriptionId))
    if (membershipId) {
      await tx
        .update(clubMemberships)
        .set({ autoRenew: status === "authorized" })
        .where(eq(clubMemberships.id, membershipId))
    }
  })
}

async function syncCharge(
  token: string,
  mpUserId: string,
  subscription: OnlineSubscription,
  mpPaymentId: string,
  status: string | undefined,
  log: FastifyBaseLogger
) {
  let order = await db.query.onlinePayments.findFirst({
    where: eq(onlinePayments.mpPaymentId, mpPaymentId),
  })
  if (order?.status === "approved" && status === "approved") return
  if (!order && status !== "approved") return
  const payment = await getPayment(token, mpPaymentId)
  if (!order) {
    if (payment.status !== "approved") return
    const plan = await db.query.clubPlans.findFirst({
      where: eq(clubPlans.id, subscription.planId),
      columns: { name: true },
    })
    await db
      .insert(onlinePayments)
      .values({
        establishmentId: subscription.establishmentId,
        customerId: subscription.customerId,
        kind: "club",
        description: plan?.name ?? "Assinatura",
        planId: subscription.planId,
        subscriptionId: subscription.id,
        amount: subscription.amount,
        mpPaymentId,
      })
      .onConflictDoNothing()
    order = await db.query.onlinePayments.findFirst({
      where: eq(onlinePayments.mpPaymentId, mpPaymentId),
    })
  }
  if (order) await applyPayment(order.id, payment, mpUserId, log)
}

/** Sessões do pacote ainda não usadas; horário que já começou conta como uso. */
async function unusedSessions(
  executor: typeof db | DbTransaction,
  purchase: { id: string; remainingSessions: number }
) {
  const [{ started }] = await executor
    .select({ started: sql<number>`count(*)::int` })
    .from(appointments)
    .where(
      and(
        eq(appointments.customerServicePackageId, purchase.id),
        eq(appointments.status, "scheduled"),
        or(
          isNotNull(appointments.serviceDoneAt),
          lte(appointments.startTime, new Date())
        )
      )
    )
  return Math.max(0, purchase.remainingSessions - started)
}

type Quote = { order: OnlinePayment; cents: number }

async function quotePackage(
  executor: typeof db | DbTransaction,
  purchaseId: string
): Promise<Quote[]> {
  const [purchase, order] = await Promise.all([
    executor.query.customerServicePackages.findFirst({
      where: eq(customerServicePackages.id, purchaseId),
    }),
    executor.query.onlinePayments.findFirst({
      where: and(
        eq(onlinePayments.purchaseId, purchaseId),
        eq(onlinePayments.activated, true)
      ),
    }),
  ])
  if (!purchase || !order || purchase.canceledAt) return []
  const total = packageRefundCents({
    amountCents: cents(order.amount),
    totalSessions: purchase.totalSessions,
    unusedSessions: await unusedSessions(executor, purchase),
    paidAt: order.paidAt ?? order.createdAt,
    expiresAt: purchase.expiresAt,
    now: new Date(),
  })
  return [withoutRefunded(order, total)]
}

// O que o dono já devolveu por conta própria sai do valor a devolver.
function withoutRefunded(order: OnlinePayment, total: number): Quote {
  const left = cents(order.amount) - cents(order.refundedAmount)
  const already = cents(order.refundedAmount)
  return { order, cents: Math.max(0, Math.min(total - already, left)) }
}

async function quoteMembership(
  executor: typeof db | DbTransaction,
  membership: typeof clubMemberships.$inferSelect
): Promise<Quote[]> {
  const today = saoPauloDay()
  const now = new Date()
  const orders = await executor
    .select()
    .from(onlinePayments)
    .where(
      and(
        eq(onlinePayments.membershipId, membership.id),
        eq(onlinePayments.activated, true),
        gte(onlinePayments.periodEnd, today)
      )
    )
    .orderBy(asc(onlinePayments.periodStart))
  const covered = await executor
    .select({ serviceId: clubPlanServices.serviceId })
    .from(clubPlanServices)
    .where(eq(clubPlanServices.planId, membership.planId))
  const quotes: Quote[] = []
  for (const order of orders) {
    if (!order.periodStart || !order.periodEnd) continue
    const [used] = await executor
      .select({
        count: sql<number>`count(*)::int`,
        total: sql<string>`coalesce(sum(${services.price}), 0)`,
      })
      .from(appointments)
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .where(
        and(
          eq(appointments.establishmentId, membership.establishmentId),
          eq(appointments.customerId, membership.customerId),
          gte(appointments.date, order.periodStart),
          lte(appointments.date, order.periodEnd),
          or(
            and(
              eq(appointments.status, "completed"),
              eq(appointments.paymentType, "subscription")
            ),
            // Serviço feito com a comanda ainda aberta.
            and(
              eq(appointments.status, "scheduled"),
              or(
                isNotNull(appointments.serviceDoneAt),
                lte(appointments.startTime, now)
              ),
              ...(covered.length > 0
                ? [
                    inArray(
                      appointments.serviceId,
                      covered.map(row => row.serviceId)
                    ),
                  ]
                : [])
            )
          )
        )
      )
    quotes.push(
      withoutRefunded(
        order,
        clubRefundCents({
          amountCents: cents(order.amount),
          usedCents: cents(used.total),
          usedCount: used.count,
          paidAt: order.paidAt ?? order.createdAt,
          periodStart: order.periodStart,
          periodEnd: order.periodEnd,
          today,
          now,
        })
      )
    )
  }
  return quotes
}

const sumCents = (quotes: Quote[]) =>
  quotes.reduce((sum, quote) => sum + quote.cents, 0)

/** Marca as devoluções para `settleRefund` executar depois da transação. */
async function requestRefunds(tx: DbTransaction, quotes: Quote[]) {
  const ids: string[] = []
  for (const quote of quotes) {
    if (quote.cents === 0) continue
    await tx
      .update(onlinePayments)
      .set({
        refundAmount: reais(quote.cents),
        refundStatus: "pending",
        refundError: null,
        refundAttempts: 0,
        refundTriedAt: null,
      })
      .where(eq(onlinePayments.id, quote.order.id))
    ids.push(quote.order.id)
  }
  return ids
}

/** Acaba com o pacote; agendamentos marcados voltam ao preço avulso. */
async function closePurchase(tx: DbTransaction, purchaseId: string) {
  await tx
    .update(appointments)
    .set({ customerServicePackageId: null })
    .where(
      and(
        eq(appointments.customerServicePackageId, purchaseId),
        eq(appointments.status, "scheduled"),
        isNull(appointments.serviceDoneAt),
        gt(appointments.startTime, new Date())
      )
    )
  await tx
    .update(customerServicePackages)
    .set({ remainingSessions: 0, canceledAt: new Date() })
    .where(eq(customerServicePackages.id, purchaseId))
}

async function closeMembership(tx: DbTransaction, membershipId: string) {
  await tx
    .update(clubMemberships)
    .set({ status: "canceled", autoRenew: false })
    .where(eq(clubMemberships.id, membershipId))
  return stopCharges(tx, membershipId)
}

function stopCharges(tx: DbTransaction, membershipId: string) {
  return tx
    .update(onlineSubscriptions)
    .set({ status: "canceling" })
    .where(
      and(
        eq(onlineSubscriptions.membershipId, membershipId),
        inArray(onlineSubscriptions.status, ["pending", "authorized", "paused"])
      )
    )
    .returning()
}

/** Cancela um pacote pago online e devolve a parte não usada. */
export async function cancelOnlinePackage(
  purchaseId: string,
  log: FastifyBaseLogger
) {
  const { refundIds, total } = await db.transaction(async tx => {
    const [purchase] = await tx
      .select({ canceledAt: customerServicePackages.canceledAt })
      .from(customerServicePackages)
      .where(eq(customerServicePackages.id, purchaseId))
      .for("update")
    if (!purchase || purchase.canceledAt) {
      throw new BadRequestError("Este pacote já foi cancelado")
    }
    const quotes = await quotePackage(tx, purchaseId)
    const refundIds = await requestRefunds(tx, quotes)
    await closePurchase(tx, purchaseId)
    return { refundIds, total: sumCents(quotes) }
  })
  for (const id of refundIds) await settleRefund(id, log)
  return total
}

/**
 * Cancela a assinatura: para a cobrança no cartão e devolve a parte não usada
 * do que foi pago online. Mensalidade paga no salão o dono acerta lá.
 */
export async function cancelMembership(
  input: { establishmentId: string; membershipId: string },
  log: FastifyBaseLogger
) {
  const result = await db.transaction(async tx => {
    const [membership] = await tx
      .select()
      .from(clubMemberships)
      .where(
        and(
          eq(clubMemberships.id, input.membershipId),
          eq(clubMemberships.establishmentId, input.establishmentId)
        )
      )
      .for("update")
    if (!membership || membership.status === "canceled") return null
    const quotes = await quoteMembership(tx, membership)
    const refundIds = await requestRefunds(tx, quotes)
    const stopped = await closeMembership(tx, membership.id)
    return { refundIds, stopped, total: sumCents(quotes) }
  })
  if (!result) return 0
  for (const subscription of result.stopped) {
    await settleCancellation(subscription, log)
  }
  for (const id of result.refundIds) await settleRefund(id, log)
  return result.total
}

/** Para só a cobrança automática: a assinatura vale até o fim do mês pago. */
export async function stopAutoRenewal(
  membershipId: string,
  log: FastifyBaseLogger
) {
  const stopped = await db.transaction(async tx => {
    await tx
      .update(clubMemberships)
      .set({ autoRenew: false })
      .where(eq(clubMemberships.id, membershipId))
    return stopCharges(tx, membershipId)
  })
  for (const subscription of stopped) {
    await settleCancellation(subscription, log)
  }
}

/** Autorização de cartão ainda sem mensalidade paga: só cancela. */
export async function cancelUnpaidSubscription(
  subscriptionId: string,
  log: FastifyBaseLogger
) {
  const [subscription] = await db
    .update(onlineSubscriptions)
    .set({ status: "canceling" })
    .where(
      and(
        eq(onlineSubscriptions.id, subscriptionId),
        inArray(onlineSubscriptions.status, ["pending", "authorized", "paused"])
      )
    )
    .returning()
  if (subscription) await settleCancellation(subscription, log)
}

/** Confirma no Mercado Pago o fim da cobrança. Se falhar, o job repete. */
export async function settleCancellation(
  subscription: OnlineSubscription,
  log: FastifyBaseLogger
) {
  try {
    const preapprovalId = subscription.mpPreapprovalId
    if (preapprovalId) {
      await withAccount(subscription.establishmentId, log, async token => {
        const { status } = await getPreapproval(token, preapprovalId)
        if (status !== "cancelled")
          await cancelPreapproval(token, preapprovalId)
      })
    }
    await db
      .update(onlineSubscriptions)
      .set({ status: "canceled" })
      .where(eq(onlineSubscriptions.id, subscription.id))
    // Cobrança que saiu junto com o cancelamento é achada e devolvida.
    if (preapprovalId) await syncSubscription(subscription.id, log)
    return true
  } catch (err) {
    log.error(err, "Erro ao cancelar a mensalidade automática")
    return false
  }
}

function refundErrorText(err: unknown) {
  if (err instanceof BadRequestError) return err.message
  if (err instanceof MercadoPagoError) {
    if (/insufficient|balance|saldo|not enough|amount_not/i.test(err.body)) {
      return "Saldo insuficiente na conta do Mercado Pago"
    }
    if (/\b(2024|15016)\b|too old/i.test(err.body)) {
      return "O prazo de 180 dias do Mercado Pago para devolver já passou"
    }
    return `O Mercado Pago recusou a devolução (erro ${err.status})`
  }
  return "Não foi possível falar com o Mercado Pago"
}

/** Executa a devolução pedida. Se falhar, avisa o dono e o job repete. */
export async function settleRefund(orderId: string, log: FastifyBaseLogger) {
  const [order] = await db
    .update(onlinePayments)
    .set({ refundTriedAt: new Date() })
    .where(
      and(
        eq(onlinePayments.id, orderId),
        inArray(onlinePayments.refundStatus, ["pending", "failed"])
      )
    )
    .returning()
  if (!order?.mpPaymentId || !order.refundAmount) return
  const mpPaymentId = order.mpPaymentId
  const amount = cents(order.refundAmount)
  const before = cents(order.refundedAmount)
  try {
    const refundedCents = await withAccount(
      order.establishmentId,
      log,
      async token => {
        // Uma tentativa anterior pode ter dado certo sem a resposta chegar.
        const payment = await getPayment(token, mpPaymentId)
        const current = cents(payment.transaction_amount_refunded)
        if (current >= before + amount) return current
        const full = before === 0 && amount === cents(order.amount)
        const refund = await refundPayment(
          token,
          mpPaymentId,
          full ? undefined : amount / 100,
          // Mesma chave até haver uma recusa: repetir não devolve em dobro.
          `devolucao-${order.id}-${before}-${amount}-${order.refundAttempts}`
        )
        if (["rejected", "cancelled"].includes(refund.status)) {
          throw new MercadoPagoError(422, `refund ${refund.status}`)
        }
        // Em análise: o job confere de novo.
        return refund.status === "approved" ? before + amount : null
      }
    )
    if (refundedCents !== null) await recordRefund(order.id, refundedCents, log)
  } catch (err) {
    log.error(err, "Erro ao devolver pagamento online")
    const refused = err instanceof MercadoPagoError && err.status < 500
    const refundError = refundErrorText(err)
    await db
      .update(onlinePayments)
      .set({
        refundStatus: "failed",
        refundError,
        refundAttempts: refused
          ? sql`${onlinePayments.refundAttempts} + 1`
          : order.refundAttempts,
      })
      .where(
        and(
          eq(onlinePayments.id, order.id),
          ne(onlinePayments.refundStatus, "done")
        )
      )
    if (order.refundStatus !== "failed") {
      await notifyOwner(
        order.establishmentId,
        {
          title: "Devolução não concluída",
          body: `${refundError}. Falta devolver R$ ${reais(amount).replace(".", ",")} de "${order.description}".`,
          tag: `devolucao-${order.id}`,
        },
        log
      )
    }
  }
}

/**
 * Lança no faturamento o que já foi devolvido, uma vez só. Devolução total
 * feita fora do Agendar também encerra o pacote ou a assinatura.
 */
async function recordRefund(
  orderId: string,
  totalCents: number,
  log: FastifyBaseLogger
) {
  const stopped = await db.transaction(async tx => {
    const [order] = await tx
      .select()
      .from(onlinePayments)
      .where(eq(onlinePayments.id, orderId))
      .for("update")
    if (!order) return []
    const before = cents(order.refundedAmount)
    const delta = totalCents - before
    if (delta <= 0) return []
    const requested =
      order.refundStatus === "pending" || order.refundStatus === "failed"
    // O pedido termina quando o devolvido alcança o que faltava.
    const settled = delta >= cents(order.refundAmount)
    await tx
      .update(onlinePayments)
      .set({
        refundedAmount: reais(totalCents),
        ...(!requested || settled
          ? { refundStatus: "done" as const, refundError: null }
          : {}),
      })
      .where(eq(onlinePayments.id, order.id))
    if (!order.activated) return []
    const today = saoPauloDay()
    await tx.insert(clubPayments).values({
      establishmentId: order.establishmentId,
      customerId: order.customerId,
      membershipId: order.membershipId,
      planName:
        order.kind === "package"
          ? `Pacote: ${order.description}`
          : order.description,
      amount: reais(-delta),
      paymentType: order.paymentType ?? "other",
      online: true,
      paidAt: today,
      periodStart: order.periodStart ?? today,
      periodEnd: order.periodEnd ?? today,
    })
    if (requested || totalCents < cents(order.amount)) return []
    if (order.purchaseId) await closePurchase(tx, order.purchaseId)
    // Só o mês atual (ou futuro) devolvido encerra a assinatura.
    if (order.membershipId && order.periodEnd && order.periodEnd >= today) {
      return closeMembership(tx, order.membershipId)
    }
    return []
  })
  for (const subscription of stopped) {
    await settleCancellation(subscription, log)
  }
}

/**
 * Devolução decidida pelo dono (falta, cortesia...), com o valor que ele
 * escolher. `cancel` também encerra o pacote ou a assinatura.
 */
export async function refundByOwner(
  input: {
    establishmentId: string
    orderId: string
    amountCents: number
    cancel: boolean
  },
  log: FastifyBaseLogger
) {
  const stopped = await db.transaction(async tx => {
    const [order] = await tx
      .select()
      .from(onlinePayments)
      .where(
        and(
          eq(onlinePayments.id, input.orderId),
          eq(onlinePayments.establishmentId, input.establishmentId)
        )
      )
      .for("update")
    if (!order || order.status !== "approved") {
      throw new BadRequestError("Pagamento não encontrado")
    }
    if (order.refundStatus === "pending" || order.refundStatus === "failed") {
      throw new BadRequestError("Já existe uma devolução em andamento")
    }
    const left = cents(order.amount) - cents(order.refundedAmount)
    if (input.amountCents > left) {
      throw new BadRequestError("O valor é maior do que falta devolver")
    }
    await requestRefunds(tx, [{ order, cents: input.amountCents }])
    if (!input.cancel) return []
    if (order.purchaseId) await closePurchase(tx, order.purchaseId)
    return order.membershipId ? closeMembership(tx, order.membershipId) : []
  })
  for (const subscription of stopped) {
    await settleCancellation(subscription, log)
  }
  await settleRefund(input.orderId, log)
}

/** Quanto o cliente recebe de volta se cancelar agora, em centavos. */
export async function quoteRefund(order: {
  purchaseId: string | null
  membershipId: string | null
}) {
  if (order.purchaseId)
    return sumCents(await quotePackage(db, order.purchaseId))
  if (!order.membershipId) return 0
  const membership = await db.query.clubMemberships.findFirst({
    where: eq(clubMemberships.id, order.membershipId),
  })
  if (!membership || membership.status === "canceled") return 0
  return sumCents(await quoteMembership(db, membership))
}

/** Mensalidades automáticas da loja que ainda cobram o cartão. */
export async function activeAutoRenewals(establishmentIds: string[]) {
  if (establishmentIds.length === 0) return []
  return db.query.onlineSubscriptions.findMany({
    where: and(
      inArray(onlineSubscriptions.establishmentId, establishmentIds),
      inArray(onlineSubscriptions.status, ["authorized", "paused", "canceling"])
    ),
  })
}

/** Desligar as assinaturas com cartões cobrando deixaria cliente sem serviço. */
export async function assertNoAutoRenewals(establishmentId: string) {
  const active = (await activeAutoRenewals([establishmentId])).filter(
    subscription => subscription.status !== "canceling"
  )
  if (active.length === 0) return
  throw new BadRequestError(
    active.length === 1
      ? "Um cliente ainda paga a mensalidade no cartão automaticamente. Cancele a assinatura dele antes de desligar."
      : `${active.length} clientes ainda pagam a mensalidade no cartão automaticamente. Cancele as assinaturas deles antes de desligar.`
  )
}
