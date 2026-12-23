import { and, eq, gte, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  customerServicePackages,
  customerServicePackageUsages,
  employeeServices,
  loyaltyPointRules,
  loyaltyPrograms,
  packages,
  services,
} from "@/db/schema"
import {
  appointmentStatusValues,
  appointments,
  paymentTypeValues,
} from "@/db/schema/appointments"
import { customerLoyaltyPoints } from "@/db/schema/customer-loyalty-points"
import { auth } from "@/middlewares/auth"
import { requireActiveSubscription } from "@/middlewares/require-active-subscription"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { getClubCoverage } from "@/routes/club/coverage"
import type { DbTransaction } from "@/utils/appointment-conflicts"
import {
  linkScheduledToPackage,
  recordPackagePayment,
} from "@/utils/package-purchase"
import { paymentAmountSchema } from "@/utils/schemas/money"

export async function updateAppointmentStatus(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)
    typedApp.register(requireActiveSubscription)
    typedApp.patch(
      "/partner/appointments/:id/status",
      {
        schema: {
          tags: ["Appointments"],
          summary: "Update appointment status",
          security: [{ bearerAuth: [] }],
          params: z.object({
            id: z.string().uuid(),
          }),
          body: z.object({
            // Cancelar exige motivo e grava quem cancelou: rota /cancel.
            status: z.enum(appointmentStatusValues).exclude(["canceled"]),
            paymentType: z.enum(paymentTypeValues),
            paymentNote: z.string().optional(),
            paymentAmount: paymentAmountSchema,
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId, employeeId } =
          await request.getCurrentEstablishmentId()
        const { id } = request.params
        const { status, paymentAmount, paymentNote, paymentType } = request.body

        await db.transaction(tx =>
          completeOrUpdateAppointment(tx, {
            appointmentId: id,
            establishmentId,
            employeeId,
            status,
            paymentAmount,
            paymentNote,
            paymentType,
          })
        )

        return reply.status(204).send(null)
      }
    )
  })
}

type PaymentType = (typeof paymentTypeValues)[number]

/**
 * Muda o status de um agendamento dentro de uma transação. Na transição para
 * "completed" processa pacote e fidelidade. Usado também pela comanda.
 */
export async function completeOrUpdateAppointment(
  tx: DbTransaction,
  input: {
    appointmentId: string
    establishmentId: string
    employeeId?: string
    status: (typeof appointmentStatusValues)[number]
    paymentType: PaymentType
    paymentAmount: string
    paymentNote?: string
    /** Todos os agendamentos da mesma comanda. */
    tabIds?: string[]
  }
) {
  const { appointmentId, status, paymentNote } = input
  let { paymentAmount, paymentType } = input

  // Trava a linha para que duas conclusões simultâneas não processem
  // pacote/fidelidade em dobro.
  const appointment = await validateAppointment(
    tx,
    appointmentId,
    input.establishmentId,
    input.employeeId
  )

  validateStatusChange(appointment.status, status)

  // Efeitos colaterais só na transição para "completed". Reenviar
  // "completed" apenas atualiza os dados de pagamento.
  const isCompleting =
    status === "completed" && appointment.status !== "completed"

  // Sessão de pacote concluída: o valor já está em Pacotes. Reenviar não pode
  // cobrar de novo como serviço.
  if (
    !isCompleting &&
    appointment.status === "completed" &&
    appointment.customerServicePackageId &&
    appointment.paymentType === "package"
  ) {
    paymentType = "package"
    paymentAmount = "0"
  }

  // Assinatura do clube: só com assinatura ativa no dia e dentro do limite
  // do mês; o serviço sai sem cobrança (a receita é a mensalidade).
  if (paymentType === "subscription") {
    if (isCompleting) {
      const coverage = await getClubCoverage(tx, {
        establishmentId: input.establishmentId,
        customerId: appointment.customerId,
        day: appointment.date,
      })
      if (!coverage) {
        throw new BadRequestError("Cliente sem assinatura ativa nesta data")
      }
      if (
        coverage.serviceIds &&
        !coverage.serviceIds.includes(appointment.serviceId)
      ) {
        throw new BadRequestError(
          `O plano ${coverage.planName} não inclui este serviço`
        )
      }
      if (!coverage.covered) {
        throw new BadRequestError(
          `Limite da assinatura atingido (${coverage.usedThisMonth} de ${coverage.monthlyLimit} no mês)`
        )
      }
    }
    paymentAmount = "0"
  }

  // Brinde da fidelidade: o serviço é a recompensa de um programa em que o
  // cliente já juntou os pontos; sai com valor 0 e desconta os pontos.
  let rewardProgram: { id: string; requiredPoints: number } | null = null
  if (paymentType === "loyalty") {
    if (isCompleting) {
      rewardProgram = await findLoyaltyReward(tx, {
        establishmentId: input.establishmentId,
        customerId: appointment.customerId,
        serviceId: appointment.serviceId,
      })
      if (!rewardProgram) {
        throw new BadRequestError(
          "Cliente sem brinde de fidelidade para este serviço"
        )
      }
    }
    paymentAmount = "0"
  }

  // Assinatura sai com valor 0, mas o profissional recebe comissão sobre o
  // preço do serviço.
  let commissionBase: string | null =
    paymentType === "package" ? appointment.commissionBase : null
  // O percentual fica gravado na conclusão; reenviar não muda.
  let commissionRate = appointment.commissionRate
  if (isCompleting) {
    const relation = await tx.query.employeeServices.findFirst({
      where: and(
        eq(employeeServices.employeeId, appointment.employeeId),
        eq(employeeServices.serviceId, appointment.serviceId)
      ),
      columns: { commission: true },
    })
    commissionRate = relation?.commission ?? "0"
  }
  if (paymentType === "subscription") {
    const service = await tx.query.services.findFirst({
      where: eq(services.id, appointment.serviceId),
      columns: { price: true },
    })
    commissionBase = service?.price ?? null
  }

  let activatedPackage = false
  if (isCompleting && appointment.customerServicePackageId) {
    const session = await handlePackageUsageOnCompletion(
      tx,
      appointment.customerServicePackageId,
      appointment.serviceId,
      appointment.id,
      {
        establishmentId: appointment.establishmentId,
        customerId: appointment.customerId,
        date: appointment.date,
      },
      { paymentType, paymentAmount }
    )
    activatedPackage = session?.activated ?? false
    // O valor do pacote foi para Pacotes; a sessão sai com valor 0.
    if (session?.charged) {
      paymentType = "package"
      paymentAmount = "0"
    }
    if (session && paymentType === "package") {
      commissionBase = session.commissionBase
      commissionRate = session.commissionRate
    }
  }

  await tx
    .update(appointments)
    .set({
      status,
      paymentAmount,
      paymentNote,
      paymentType,
      commissionBase,
      commissionRate,
      ...(isCompleting && { completedAt: new Date() }),
    })
    .where(eq(appointments.id, appointmentId))

  // Primeira sessão de um pacote comprado e ainda não pago: a comanda cobrou
  // o pacote agora. Os outros agendamentos já marcados dos serviços dele
  // passam a sair do saldo. Só depois de concluir este, que até aqui ainda
  // contava como reserva do saldo.
  if (activatedPackage && appointment.customerServicePackageId) {
    await linkScheduledToPackage(tx, {
      establishmentId: appointment.establishmentId,
      customerId: appointment.customerId,
      purchaseId: appointment.customerServicePackageId,
      skipIds: input.tabIds,
    })
  }

  if (isCompleting) {
    if (rewardProgram) {
      await deductLoyaltyPoints(tx, appointment.customerId, rewardProgram)
    } else if (
      paymentType !== "subscription" &&
      paymentType !== "package" &&
      !appointment.customerServicePackageId
    ) {
      // Atendimento pela assinatura ou pelo pacote não soma pontos na
      // fidelidade.
      await addLoyaltyPoints(tx, appointment.customerId, appointment.serviceId)
    }
  }

  return appointment
}

/**
 * Adiciona pontos de fidelidade ao cliente após completar um agendamento
 * Busca as regras de pontos do serviço e credita os pontos ao cliente
 */
async function addLoyaltyPoints(
  tx: DbTransaction,
  customerId: string,
  serviceId: string
): Promise<void> {
  const [loyaltyService] = await tx
    .select({
      programId: loyaltyPointRules.loyaltyProgramId,
      points: loyaltyPointRules.points,
    })
    .from(loyaltyPointRules)
    .where(eq(loyaltyPointRules.serviceId, serviceId))

  if (!loyaltyService) {
    return
  }

  const { programId, points } = loyaltyService

  const [existingPoints] = await tx
    .select()
    .from(customerLoyaltyPoints)
    .where(
      and(
        eq(customerLoyaltyPoints.customerId, customerId),
        eq(customerLoyaltyPoints.loyaltyProgramId, programId)
      )
    )

  if (existingPoints) {
    // Cliente já tem pontos neste programa - adiciona mais pontos
    await tx
      .update(customerLoyaltyPoints)
      .set({
        points: sql`${customerLoyaltyPoints.points} + ${points}`,
      })
      .where(eq(customerLoyaltyPoints.id, existingPoints.id))
  } else {
    // Primeira vez do cliente neste programa - cria registro inicial
    await tx.insert(customerLoyaltyPoints).values({
      customerId,
      loyaltyProgramId: programId,
      points,
    })
  }
}

/**
 * Programa de fidelidade em que o serviço é a recompensa e o cliente já tem
 * pontos suficientes para o brinde. `null` quando não há brinde disponível.
 */
export async function findLoyaltyReward(
  tx: DbTransaction,
  input: { establishmentId: string; customerId: string; serviceId: string }
) {
  const [reward] = await tx
    .select({
      id: loyaltyPrograms.id,
      requiredPoints: loyaltyPrograms.requiredPoints,
    })
    .from(loyaltyPrograms)
    .innerJoin(
      customerLoyaltyPoints,
      and(
        eq(customerLoyaltyPoints.loyaltyProgramId, loyaltyPrograms.id),
        eq(customerLoyaltyPoints.customerId, input.customerId)
      )
    )
    .where(
      and(
        eq(loyaltyPrograms.establishmentId, input.establishmentId),
        eq(loyaltyPrograms.serviceRewardId, input.serviceId),
        eq(loyaltyPrograms.active, true),
        gte(customerLoyaltyPoints.points, loyaltyPrograms.requiredPoints)
      )
    )
    .limit(1)
  return reward ?? null
}

/** Desconta do cliente os pontos do brinde usado. */
async function deductLoyaltyPoints(
  tx: DbTransaction,
  customerId: string,
  program: { id: string; requiredPoints: number }
): Promise<void> {
  await tx
    .update(customerLoyaltyPoints)
    .set({
      points: sql`greatest(0, ${customerLoyaltyPoints.points} - ${program.requiredPoints})`,
    })
    .where(
      and(
        eq(customerLoyaltyPoints.customerId, customerId),
        eq(customerLoyaltyPoints.loyaltyProgramId, program.id)
      )
    )
}

/**
 * Processa o uso de pacote de serviços ao completar um agendamento
 * Registra o uso e decrementa as sessões restantes do pacote
 */
async function handlePackageUsageOnCompletion(
  tx: DbTransaction,
  packageId: string,
  serviceId: string,
  appointmentId: string,
  owner: {
    establishmentId: string
    customerId: string
    date: string
  },
  payment: { paymentType: PaymentType; paymentAmount: string }
) {
  // Registra o uso do pacote neste agendamento
  await tx.insert(customerServicePackageUsages).values({
    customerServicePackageId: packageId,
    serviceId,
    appointmentId,
    usedAt: new Date(),
  })

  // Busca as sessões restantes do pacote
  const [packageData] = await tx
    .select({
      remainingSessions: customerServicePackages.remainingSessions,
      totalSessions: customerServicePackages.totalSessions,
      paid: customerServicePackages.paid,
      paidAmount: customerServicePackages.paidAmount,
      name: packages.name,
      price: packages.price,
      commission: packages.commission,
    })
    .from(customerServicePackages)
    .innerJoin(
      packages,
      eq(customerServicePackages.servicePackageId, packages.id)
    )
    .where(eq(customerServicePackages.id, packageId))
    .for("update", { of: customerServicePackages })

  if (!packageData) {
    return null
  }

  // Pacote ainda não pago: a comanda está cobrando ele agora.
  const charged =
    !packageData.paid &&
    !["package", "loyalty", "subscription"].includes(payment.paymentType)
  if (charged) {
    await recordPackagePayment(tx, {
      ...payment,
      establishmentId: owner.establishmentId,
      customerId: owner.customerId,
      purchaseId: packageId,
      packageName: packageData.name,
      amount: payment.paymentAmount,
      date: owner.date,
    })
  }

  // Decrementa as sessões restantes e marca como pago
  await tx
    .update(customerServicePackages)
    .set({
      remainingSessions: sql`greatest(0, ${customerServicePackages.remainingSessions} - 1)`,
      paid: true,
    })
    .where(eq(customerServicePackages.id, packageId))

  // Comissão da sessão: a parte dela no valor pago, com o percentual do
  // pacote.
  const paidAmount = Number(
    charged
      ? payment.paymentAmount
      : (packageData.paidAmount ?? packageData.price)
  )
  return {
    charged,
    activated: !packageData.paid,
    commissionBase: (
      paidAmount / Math.max(packageData.totalSessions, 1)
    ).toFixed(2),
    commissionRate: packageData.commission,
  }
}

/**
 * Valida se o agendamento existe e pertence ao estabelecimento
 */
async function validateAppointment(
  tx: DbTransaction,
  appointmentId: string,
  establishmentId: string,
  employeeId?: string
) {
  const [appointment] = await tx
    .select()
    .from(appointments)
    .where(
      and(
        eq(appointments.id, appointmentId),
        eq(appointments.establishmentId, establishmentId),
        employeeId ? eq(appointments.employeeId, employeeId) : undefined
      )
    )
    .for("update")

  if (!appointment) {
    throw new BadRequestError("Agendamento não encontrado")
  }

  return appointment
}

/**
 * Valida se é permitido mudar o status do agendamento
 */
function validateStatusChange(currentStatus: string, newStatus: string): void {
  if (currentStatus === "completed" && newStatus !== "completed") {
    throw new BadRequestError("Cannot change status of completed appointment")
  }
}
