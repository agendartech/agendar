import { and, asc, eq, gt, isNull } from "drizzle-orm"
import { db } from "@/db"
import {
  appointments,
  clubPayments,
  customerServicePackages,
  customers,
  establishments,
  packages,
} from "@/db/schema"
import type { paymentTypeValues } from "@/db/schema/payment-type"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { getClubCoverage } from "@/routes/club/coverage"
import type { DbTransaction } from "@/utils/appointment-conflicts"
import { getOpenPackages } from "@/utils/package-coverage"

/**
 * Compra de pacote no mesmo fluxo da assinatura: o cliente (pelo link) ou o
 * dono (no painel) cria a compra, que fica aguardando pagamento
 * (`paid = false`). Quando o dono registra o pagamento, o pacote é ativado e
 * todas as sessões, inclusive a primeira, são agendadas normalmente.
 */
export async function createPackagePurchase(input: {
  establishmentId: string
  customerId: string
  packageId: string
}) {
  const establishment = await db.query.establishments.findFirst({
    where: eq(establishments.id, input.establishmentId),
    columns: { packagesEnabled: true },
  })
  if (!establishment?.packagesEnabled) {
    throw new BadRequestError("Esta loja não está vendendo pacotes")
  }
  const pack = await db.query.packages.findFirst({
    where: and(
      eq(packages.id, input.packageId),
      eq(packages.establishmentId, input.establishmentId),
      eq(packages.active, true)
    ),
    with: { packageItems: true },
  })
  if (!pack) throw new BadRequestError("Pacote não encontrado")
  const totalSessions = pack.packageItems.reduce(
    (total, item) => total + item.quantity,
    0
  )
  if (totalSessions === 0) {
    throw new BadRequestError("Pacote sem serviços")
  }
  const customer = await db.query.customers.findFirst({
    where: and(
      eq(customers.id, input.customerId),
      eq(customers.establishmentId, input.establishmentId),
      isNull(customers.deletedAt)
    ),
    columns: { id: true },
  })
  if (!customer) throw new BadRequestError("Cliente não encontrado")

  const pending = await db.query.customerServicePackages.findFirst({
    where: and(
      eq(customerServicePackages.customerId, input.customerId),
      eq(customerServicePackages.servicePackageId, input.packageId),
      eq(customerServicePackages.paid, false),
      gt(customerServicePackages.remainingSessions, 0)
    ),
    columns: { id: true },
  })
  if (pending) {
    throw new BadRequestError("Este pacote já está aguardando pagamento")
  }

  const [created] = await db
    .insert(customerServicePackages)
    .values({
      customerId: input.customerId,
      servicePackageId: input.packageId,
      totalSessions,
      remainingSessions: totalSessions,
      paid: false,
    })
    .returning({ id: customerServicePackages.id })
  return created.id
}

/**
 * Registra o pagamento do pacote no salão: ativa o pacote, lança o valor no
 * faturamento do dia (em `club_payments`, junto das mensalidades) e prende ao
 * pacote os agendamentos já marcados dos serviços dele, para a comanda não
 * cobrar de novo.
 */
export async function payPackagePurchase(input: PackagePaymentInput) {
  return db.transaction(tx => payPackagePurchaseIn(tx, input))
}

interface PackagePaymentInput {
  establishmentId: string
  purchaseId: string
  paymentType: (typeof paymentTypeValues)[number]
  date: string
  // Pago pelo Mercado Pago (utils/online-payments.ts), com o valor cobrado.
  online?: { amount: string }
}

/** `payPackagePurchase` dentro de uma transação já aberta. */
export async function payPackagePurchaseIn(
  tx: DbTransaction,
  input: PackagePaymentInput
) {
  const [purchase] = await tx
    .select({
      id: customerServicePackages.id,
      paid: customerServicePackages.paid,
      customerId: customerServicePackages.customerId,
      packageName: packages.name,
      price: packages.price,
    })
    .from(customerServicePackages)
    .innerJoin(
      packages,
      eq(customerServicePackages.servicePackageId, packages.id)
    )
    .where(
      and(
        eq(customerServicePackages.id, input.purchaseId),
        eq(packages.establishmentId, input.establishmentId)
      )
    )
    .for("update")
  if (!purchase) throw new BadRequestError("Pacote não encontrado")
  if (purchase.paid) throw new BadRequestError("Este pacote já está pago")

  await tx
    .update(customerServicePackages)
    .set({ paid: true, purchasedAt: new Date() })
    .where(eq(customerServicePackages.id, purchase.id))
  await recordPackagePayment(tx, {
    ...input,
    customerId: purchase.customerId,
    packageName: purchase.packageName,
    amount: input.online?.amount ?? purchase.price,
    online: !!input.online,
  })

  const linked = await linkScheduledToPackage(tx, {
    establishmentId: input.establishmentId,
    customerId: purchase.customerId,
    purchaseId: purchase.id,
  })
  return { linked }
}

/**
 * Lança o pagamento do pacote no faturamento, como Pacotes, e guarda quanto
 * foi pago (base da comissão das sessões). Usado no painel e na comanda.
 */
export async function recordPackagePayment(
  tx: DbTransaction,
  input: {
    establishmentId: string
    customerId: string
    purchaseId: string
    packageName: string
    amount: string
    paymentType: (typeof paymentTypeValues)[number]
    date: string
    online?: boolean
  }
) {
  await tx
    .update(customerServicePackages)
    .set({ paid: true, paidAmount: input.amount })
    .where(eq(customerServicePackages.id, input.purchaseId))
  await tx.insert(clubPayments).values({
    establishmentId: input.establishmentId,
    customerId: input.customerId,
    planName: `Pacote: ${input.packageName}`,
    amount: input.amount,
    paymentType: input.paymentType,
    online: input.online ?? false,
    paidAt: input.date,
    periodStart: input.date,
    periodEnd: input.date,
  })
}

/**
 * Pacote que acabou de ser pago: agendamentos que o cliente já marcou (preço
 * normal) dos serviços do pacote passam a sair do saldo dele, até acabar o
 * saldo. Serviço que a assinatura cobre fica com a assinatura.
 */
export async function linkScheduledToPackage(
  tx: DbTransaction,
  input: {
    establishmentId: string
    customerId: string
    purchaseId: string
    // Agendamentos da comanda que está fechando: já vieram com forma de
    // pagamento e valor, então não mudam de pacote no meio. O que ficou de
    // fora da comanda, mesmo no mesmo dia, passa a sair do saldo.
    skipIds?: string[]
  }
) {
  const [open] = (await getOpenPackages(tx, input.customerId)).filter(
    pkg => pkg.id === input.purchaseId
  )
  if (!open) return 0
  const scheduled = await tx
    .select({
      id: appointments.id,
      serviceId: appointments.serviceId,
      date: appointments.date,
    })
    .from(appointments)
    .where(
      and(
        eq(appointments.customerId, input.customerId),
        eq(appointments.establishmentId, input.establishmentId),
        eq(appointments.status, "scheduled"),
        isNull(appointments.customerServicePackageId)
      )
    )
    .orderBy(asc(appointments.startTime))
  let free = open.free
  let linked = 0
  for (const appointment of scheduled) {
    if (free === 0) break
    if (!open.serviceIds.includes(appointment.serviceId)) continue
    if (input.skipIds?.includes(appointment.id)) continue
    const club = await getClubCoverage(tx, {
      establishmentId: input.establishmentId,
      customerId: input.customerId,
      day: appointment.date,
    })
    const clubCovers =
      !!club?.covered &&
      (club.serviceIds === null ||
        club.serviceIds.includes(appointment.serviceId))
    if (clubCovers) continue
    await tx
      .update(appointments)
      .set({ customerServicePackageId: input.purchaseId })
      .where(eq(appointments.id, appointment.id))
    free--
    linked++
  }
  return linked
}

/**
 * Cancela um pacote que ainda aguarda pagamento (pelo dono no painel ou pelo
 * próprio cliente no link). Os agendamentos presos a ele continuam marcados
 * e voltam ao preço avulso do serviço.
 */
export async function cancelPendingPackagePurchase(purchaseId: string) {
  await db.transaction(async tx => {
    await tx
      .update(appointments)
      .set({ customerServicePackageId: null })
      .where(eq(appointments.customerServicePackageId, purchaseId))
    await tx
      .delete(customerServicePackages)
      .where(
        and(
          eq(customerServicePackages.id, purchaseId),
          eq(customerServicePackages.paid, false)
        )
      )
  })
}
