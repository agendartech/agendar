import { and, eq, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  customerServicePackages,
  customerServicePackageUsages,
  loyaltyPointRules,
  loyaltyPrograms,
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
            status: z.enum(appointmentStatusValues),
            paymentType: z.enum(paymentTypeValues),
            paymentNote: z.string().optional(),
            paymentAmount: z.string(),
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

        return reply.status(204).send()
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
  }
) {
  const { appointmentId, status, paymentNote, paymentType } = input
  let { paymentAmount } = input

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

  // Assinatura sai com valor 0, mas o profissional recebe comissão sobre o
  // preço do serviço.
  let commissionBase: string | null = null
  if (paymentType === "subscription") {
    const service = await tx.query.services.findFirst({
      where: eq(services.id, appointment.serviceId),
      columns: { price: true },
    })
    commissionBase = service?.price ?? null
  }

  if (isCompleting && appointment.customerServicePackageId) {
    await handlePackageUsageOnCompletion(
      tx,
      appointment.customerServicePackageId,
      appointment.serviceId,
      appointment.id
    )
  }

  await tx
    .update(appointments)
    .set({ status, paymentAmount, paymentNote, paymentType, commissionBase })
    .where(eq(appointments.id, appointmentId))

  if (isCompleting) {
    await handleLoyaltyPointsOnCompletion(
      tx,
      appointment.customerId,
      appointment.serviceId,
      paymentType
    )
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
 * Deduz pontos de fidelidade do cliente ao usar fidelidade como pagamento
 * Subtrai os pontos necessários (requiredPoints) do programa de fidelidade
 */
async function deductLoyaltyPoints(
  tx: DbTransaction,
  customerId: string,
  serviceId: string
): Promise<void> {
  const programIds = await tx
    .selectDistinctOn([loyaltyPointRules.loyaltyProgramId])
    .from(loyaltyPointRules)
    .where(eq(loyaltyPointRules.serviceId, serviceId))

  for (const { loyaltyProgramId } of programIds) {
    const [customerPoints] = await tx
      .select()
      .from(customerLoyaltyPoints)
      .where(
        and(
          eq(customerLoyaltyPoints.customerId, customerId),
          eq(customerLoyaltyPoints.loyaltyProgramId, loyaltyProgramId)
        )
      )

    if (!customerPoints) {
      continue
    }

    const [program] = await tx
      .select()
      .from(loyaltyPrograms)
      .where(eq(loyaltyPrograms.id, loyaltyProgramId))

    if (!program) {
      continue
    }

    // Subtrai os pontos necessários, garantindo que não fique negativo
    await tx
      .update(customerLoyaltyPoints)
      .set({
        points: sql`greatest(0, ${customerLoyaltyPoints.points} - ${program.requiredPoints})`,
      })
      .where(eq(customerLoyaltyPoints.id, customerPoints.id))
  }
}

/**
 * Processa a lógica de fidelidade ao completar um agendamento
 * - Se pagamento for com fidelidade: deduz pontos
 * - Se pagamento for normal: adiciona pontos
 */
async function handleLoyaltyPointsOnCompletion(
  tx: DbTransaction,
  customerId: string,
  serviceId: string,
  paymentType: string
): Promise<void> {
  if (paymentType === "loyalty") {
    // Cliente pagou com fidelidade - DEDUZ pontos
    await deductLoyaltyPoints(tx, customerId, serviceId)
  } else {
    // Cliente pagou normalmente - ADICIONA pontos
    await addLoyaltyPoints(tx, customerId, serviceId)
  }
}

/**
 * Processa o uso de pacote de serviços ao completar um agendamento
 * Registra o uso e decrementa as sessões restantes do pacote
 */
async function handlePackageUsageOnCompletion(
  tx: DbTransaction,
  packageId: string,
  serviceId: string,
  appointmentId: string
): Promise<void> {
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
    })
    .from(customerServicePackages)
    .where(eq(customerServicePackages.id, packageId))

  if (!packageData) {
    return
  }

  // Decrementa as sessões restantes e marca como pago
  await tx
    .update(customerServicePackages)
    .set({
      remainingSessions: sql`greatest(0, ${customerServicePackages.remainingSessions} - 1)`,
      paid: true,
    })
    .where(eq(customerServicePackages.id, packageId))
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
