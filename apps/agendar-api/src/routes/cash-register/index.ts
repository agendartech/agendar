import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  sql,
} from "drizzle-orm"
import type { PgColumn } from "drizzle-orm/pg-core"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import {
  appointments,
  type CashAmounts,
  cashRegisters,
  clubPayments,
  customers,
  employees,
  productSales,
  services,
} from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { canSeeCustomerPhone } from "@/utils/employee-permissions"
import { operatorName } from "@/utils/operator-name"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"

/** Formas que passam pelo caixa (pacote, fidelidade e assinatura não). */
export const CASH_METHODS = [
  "cash",
  "pix",
  "debit_card",
  "credit_card",
  "other",
] as const
type CashMethod = (typeof CASH_METHODS)[number]
/** Formas conferidas no fechamento (dinheiro é obrigatório). */
const COUNTED_METHODS = ["cash", "pix", "debit_card", "credit_card"] as const

const toCents = (reais: string | number | null) =>
  Math.round(Number(reais ?? 0) * 100)

const amountsSchema = z.object({
  cash: z.number(),
  pix: z.number(),
  debit_card: z.number(),
  credit_card: z.number(),
  other: z.number(),
})
const expectedSchema = amountsSchema.extend({
  salesCents: z.number(),
  receipts: z.number(),
})
const countedSchema = z.object({
  cash: z.number().int().min(0),
  pix: z.number().int().min(0).nullish(),
  debit_card: z.number().int().min(0).nullish(),
  credit_card: z.number().int().min(0).nullish(),
})
const registerSchema = z.object({
  id: z.string().uuid(),
  openedAt: z.string(),
  openedByName: z.string(),
  openingCents: z.number(),
  closedAt: z.string().nullable(),
  closedByName: z.string().nullable(),
  expected: expectedSchema,
  counted: z.record(z.string(), z.number().nullable()).nullable(),
  note: z.string().nullable(),
  /** Contado − esperado por forma (positivo = sobrou). */
  difference: z
    .object({
      byMethod: z.record(z.string(), z.number().nullable()),
      totalCents: z.number(),
    })
    .nullable(),
})

/**
 * O que deveria estar no caixa: o fundo de troco em dinheiro mais o que foi
 * recebido na janela, por forma (atendimentos, produtos e mensalidades).
 */
async function computeExpected(
  establishmentId: string,
  openingCents: number,
  from: Date,
  to?: Date | null
) {
  const window = (column: PgColumn) =>
    and(gte(column, from), ...(to ? [lt(column, to)] : []))

  const [services, products, club] = await Promise.all([
    db
      .select({
        method: appointments.paymentType,
        total: sql<string>`coalesce(sum(${appointments.paymentAmount}), 0)`,
        count: sql<number>`count(*)::int`,
      })
      .from(appointments)
      .where(
        and(
          eq(appointments.establishmentId, establishmentId),
          eq(appointments.status, "completed"),
          inArray(appointments.paymentType, [...CASH_METHODS]),
          window(appointments.completedAt)
        )
      )
      .groupBy(appointments.paymentType),
    db
      .select({
        method: productSales.paymentType,
        total: sql<string>`coalesce(sum(${productSales.unitPrice} * ${productSales.quantity}), 0)`,
        count: sql<number>`count(*)::int`,
      })
      .from(productSales)
      .where(
        and(
          eq(productSales.establishmentId, establishmentId),
          eq(productSales.paid, true),
          inArray(productSales.paymentType, [...CASH_METHODS]),
          window(productSales.paidAt)
        )
      )
      .groupBy(productSales.paymentType),
    db
      .select({
        method: clubPayments.paymentType,
        total: sql<string>`coalesce(sum(${clubPayments.amount}), 0)`,
        count: sql<number>`count(*)::int`,
      })
      .from(clubPayments)
      .where(
        and(
          eq(clubPayments.establishmentId, establishmentId),
          inArray(clubPayments.paymentType, [...CASH_METHODS]),
          // Pagamento online cai na conta do Mercado Pago, não no caixa.
          eq(clubPayments.online, false),
          window(clubPayments.createdAt)
        )
      )
      .groupBy(clubPayments.paymentType),
  ])

  const expected: CashAmounts & { salesCents: number; receipts: number } = {
    cash: openingCents,
    pix: 0,
    debit_card: 0,
    credit_card: 0,
    other: 0,
    salesCents: 0,
    receipts: 0,
  }
  for (const row of [...services, ...products, ...club]) {
    const cents = toCents(row.total)
    expected[row.method as CashMethod] += cents
    expected.salesCents += cents
    expected.receipts += row.count
  }
  return expected
}

function difference(
  expected: CashAmounts,
  counted: Partial<Record<string, number | null>> | null
) {
  if (!counted) return null
  const byMethod: Record<string, number | null> = {}
  let totalCents = 0
  for (const method of COUNTED_METHODS) {
    const value = counted[method]
    const diff = value == null ? null : value - expected[method]
    byMethod[method] = diff
    totalCents += diff ?? 0
  }
  return { byMethod, totalCents }
}

type Register = typeof cashRegisters.$inferSelect

async function present(register: Register) {
  const expected =
    register.expected ??
    (await computeExpected(
      register.establishmentId,
      register.openingCents,
      register.openedAt,
      register.closedAt
    ))
  return {
    id: register.id,
    openedAt: register.openedAt.toISOString(),
    openedByName: register.openedByName,
    openingCents: register.openingCents,
    closedAt: register.closedAt?.toISOString() ?? null,
    closedByName: register.closedByName,
    expected,
    counted: register.counted ?? null,
    note: register.note,
    difference: difference(expected, register.counted ?? null),
  }
}

export async function cashRegisterRoutes(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)

    typedApp.get(
      "/cash-register",
      {
        schema: {
          tags: ["Cash register"],
          summary: "Caixa aberto (com o esperado) e os últimos fechamentos",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          response: {
            200: z.object({
              operatorName: z.string(),
              open: registerSchema.nullable(),
              closings: z.array(registerSchema),
            }),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId, partnerId, actorEmployeeId } =
          await request.getCurrentEstablishmentId()
        const [open, closings, name] = await Promise.all([
          db.query.cashRegisters.findFirst({
            where: and(
              eq(cashRegisters.establishmentId, establishmentId),
              isNull(cashRegisters.closedAt)
            ),
          }),
          db.query.cashRegisters.findMany({
            where: and(
              eq(cashRegisters.establishmentId, establishmentId),
              isNotNull(cashRegisters.closedAt)
            ),
            orderBy: desc(cashRegisters.closedAt),
            limit: 30,
          }),
          operatorName(partnerId, actorEmployeeId),
        ])
        return reply.send({
          operatorName: name,
          open: open ? await present(open) : null,
          closings: await Promise.all(closings.map(present)),
        })
      }
    )

    typedApp.post(
      "/cash-register/open",
      {
        schema: {
          tags: ["Cash register"],
          summary: "Abre o caixa com o fundo de troco (centavos)",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          body: z.object({ openingCents: z.number().int().min(0) }),
          response: { 201: z.object({ id: z.string().uuid() }) },
        },
      },
      async (request, reply) => {
        const { establishmentId, partnerId, actorEmployeeId } =
          await request.getCurrentEstablishmentId()
        const [created] = await db
          .insert(cashRegisters)
          .values({
            establishmentId,
            openingCents: request.body.openingCents,
            openedByName: await operatorName(partnerId, actorEmployeeId),
          })
          .onConflictDoNothing()
          .returning({ id: cashRegisters.id })
        if (!created) {
          throw new BadRequestError(
            "O caixa já está aberto. Feche o caixa atual antes de abrir outro."
          )
        }
        return reply.status(201).send(created)
      }
    )

    typedApp.post(
      "/cash-register/close",
      {
        schema: {
          tags: ["Cash register"],
          summary: "Fecha o caixa com a contagem (centavos)",
          description:
            "Dinheiro é obrigatório (o que está na gaveta, com o fundo de troco); Pix e cartões são opcionais.",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          body: z.object({
            counted: countedSchema,
            note: z.string().trim().max(500).optional(),
          }),
          response: { 200: registerSchema },
        },
      },
      async (request, reply) => {
        const { establishmentId, partnerId, actorEmployeeId } =
          await request.getCurrentEstablishmentId()
        const open = await db.query.cashRegisters.findFirst({
          where: and(
            eq(cashRegisters.establishmentId, establishmentId),
            isNull(cashRegisters.closedAt)
          ),
        })
        if (!open) throw new BadRequestError("O caixa não está aberto.")
        const closedAt = new Date()
        const expected = await computeExpected(
          establishmentId,
          open.openingCents,
          open.openedAt,
          closedAt
        )
        const { counted, note } = request.body
        const [closed] = await db
          .update(cashRegisters)
          .set({
            closedAt,
            closedByName: await operatorName(partnerId, actorEmployeeId),
            expected,
            counted: {
              cash: counted.cash,
              pix: counted.pix ?? null,
              debit_card: counted.debit_card ?? null,
              credit_card: counted.credit_card ?? null,
            },
            note: note || null,
          })
          .where(
            and(eq(cashRegisters.id, open.id), isNull(cashRegisters.closedAt))
          )
          .returning()
        if (!closed) {
          throw new BadRequestError(
            "O caixa mudou enquanto você mexia nele. Atualize a tela."
          )
        }
        return reply.send(await present(closed))
      }
    )

    typedApp.get(
      "/cash-register/day",
      {
        schema: {
          tags: ["Cash register"],
          summary: "Comandas do dia por cliente, com o resumo do que entrou",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          querystring: z.object({
            date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          }),
          response: {
            200: z.object({
              summary: z.object({
                toReceive: z.object({
                  count: z.number(),
                  totalCents: z.number(),
                }),
                received: z.object({
                  count: z.number(),
                  totalCents: z.number(),
                }),
                byMethod: z.record(
                  z.string(),
                  z.object({ count: z.number(), totalCents: z.number() })
                ),
                canceled: z.number(),
              }),
              tabs: z.array(
                z.object({
                  key: z.string(),
                  customer: z
                    .object({
                      id: z.string().uuid(),
                      name: z.string(),
                      phoneNumber: z.string(),
                    })
                    .nullable(),
                  status: z.enum(["open", "closed", "canceled"]),
                  totalCents: z.number(),
                  firstTime: z.string().nullable(),
                  items: z.array(
                    z.object({
                      id: z.string().uuid(),
                      kind: z.enum(["service", "product", "subscription"]),
                      name: z.string(),
                      time: z.string().nullable(),
                      professionalName: z.string().nullable(),
                      package: z.boolean(),
                      amountCents: z.number(),
                      status: z.enum(["open", "paid", "canceled"]),
                      paymentType: z.string().nullable(),
                    })
                  ),
                })
              ),
            }),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId, employeePermissions } =
          await request.getCurrentEstablishmentId()
        const showPhone = canSeeCustomerPhone(employeePermissions)
        const { date } = request.query

        const [rows, sales, club] = await Promise.all([
          db
            .select({
              id: appointments.id,
              status: appointments.status,
              startTime: appointments.startTime,
              paymentType: appointments.paymentType,
              paymentAmount: appointments.paymentAmount,
              packageId: appointments.customerServicePackageId,
              serviceName: services.name,
              servicePrice: services.price,
              employeeName: employees.name,
              customerId: customers.id,
              customerName: customers.name,
              customerPhone: customers.phoneNumber,
            })
            .from(appointments)
            .innerJoin(services, eq(appointments.serviceId, services.id))
            .innerJoin(employees, eq(appointments.employeeId, employees.id))
            .innerJoin(customers, eq(appointments.customerId, customers.id))
            .where(
              and(
                eq(appointments.establishmentId, establishmentId),
                eq(appointments.date, date)
              )
            )
            .orderBy(asc(appointments.startTime)),
          db
            .select({
              id: productSales.id,
              name: productSales.productName,
              quantity: productSales.quantity,
              unitPrice: productSales.unitPrice,
              paid: productSales.paid,
              paymentType: productSales.paymentType,
              customerId: customers.id,
              customerName: customers.name,
              customerPhone: customers.phoneNumber,
            })
            .from(productSales)
            .leftJoin(customers, eq(productSales.customerId, customers.id))
            .where(
              and(
                eq(productSales.establishmentId, establishmentId),
                eq(productSales.saleDate, date)
              )
            )
            .orderBy(asc(productSales.createdAt)),
          db
            .select({
              id: clubPayments.id,
              planName: clubPayments.planName,
              amount: clubPayments.amount,
              paymentType: clubPayments.paymentType,
              online: clubPayments.online,
              customerId: customers.id,
              customerName: customers.name,
              customerPhone: customers.phoneNumber,
            })
            .from(clubPayments)
            .leftJoin(customers, eq(clubPayments.customerId, customers.id))
            .where(
              and(
                eq(clubPayments.establishmentId, establishmentId),
                eq(clubPayments.paidAt, date)
              )
            ),
        ])

        type Item = {
          id: string
          kind: "service" | "product" | "subscription"
          name: string
          time: string | null
          professionalName: string | null
          package: boolean
          amountCents: number
          status: "open" | "paid" | "canceled"
          paymentType: string | null
        }
        type Tab = {
          key: string
          customer: { id: string; name: string; phoneNumber: string } | null
          items: Item[]
          firstTime: string | null
        }
        const tabs = new Map<string, Tab>()
        const tabFor = (
          id: string | null,
          name: string | null,
          phone: string | null
        ) => {
          const key = id ?? "balcao"
          let tab = tabs.get(key)
          if (!tab) {
            tab = {
              key,
              customer:
                id && name
                  ? { id, name, phoneNumber: (showPhone && phone) || "" }
                  : null,
              items: [],
              firstTime: null,
            }
            tabs.set(key, tab)
          }
          return tab
        }

        const byMethod: Record<string, { count: number; totalCents: number }> =
          {}
        const receive = (method: string | null, cents: number) => {
          // Pacote já pago, fidelidade e assinatura não passam pelo caixa.
          // "online" aparece no resumo do dia, mas não na conferência.
          if (
            method !== "online" &&
            !CASH_METHODS.includes(method as CashMethod)
          )
            return
          const key = method as CashMethod | "online"
          byMethod[key] ??= { count: 0, totalCents: 0 }
          byMethod[key].count += 1
          byMethod[key].totalCents += cents
        }
        let canceled = 0

        for (const row of rows) {
          const tab = tabFor(
            row.customerId,
            row.customerName,
            row.customerPhone
          )
          tab.firstTime ??= row.startTime.toISOString()
          const status =
            row.status === "completed"
              ? "paid"
              : row.status === "canceled"
                ? "canceled"
                : "open"
          const amountCents =
            status === "paid"
              ? toCents(row.paymentAmount)
              : status === "open" && !row.packageId
                ? toCents(row.servicePrice)
                : 0
          if (status === "canceled") canceled += 1
          if (status === "paid") receive(row.paymentType, amountCents)
          tab.items.push({
            id: row.id,
            kind: "service",
            name: row.serviceName,
            time: row.startTime.toISOString(),
            professionalName: row.employeeName,
            package: !!row.packageId,
            amountCents,
            status,
            paymentType: row.paymentType,
          })
        }
        for (const sale of sales) {
          const tab = tabFor(
            sale.customerId,
            sale.customerName,
            sale.customerPhone
          )
          const amountCents = toCents(sale.unitPrice) * sale.quantity
          if (sale.paid) receive(sale.paymentType, amountCents)
          tab.items.push({
            id: sale.id,
            kind: "product",
            name: `${sale.quantity}× ${sale.name}`,
            time: null,
            professionalName: null,
            package: false,
            amountCents,
            status: sale.paid ? "paid" : "open",
            paymentType: sale.paid ? sale.paymentType : null,
          })
        }
        for (const payment of club) {
          const tab = tabFor(
            payment.customerId,
            payment.customerName,
            payment.customerPhone
          )
          const amountCents = toCents(payment.amount)
          const paymentType = payment.online ? "online" : payment.paymentType
          receive(paymentType, amountCents)
          const label = payment.planName.startsWith("Pacote: ")
            ? payment.planName
            : `Assinatura ${payment.planName}`
          tab.items.push({
            id: payment.id,
            kind: "subscription",
            name: amountCents < 0 ? `Devolução: ${label}` : label,
            time: null,
            professionalName: null,
            package: false,
            amountCents,
            status: "paid",
            paymentType,
          })
        }

        let toReceiveCount = 0
        let toReceiveCents = 0
        let receivedCount = 0
        let receivedCents = 0
        const result = [...tabs.values()].map(tab => {
          const live = tab.items.filter(item => item.status !== "canceled")
          const status: "open" | "closed" | "canceled" = live.some(
            item => item.status === "open"
          )
            ? "open"
            : live.length === 0
              ? "canceled"
              : "closed"
          const totalCents = live.reduce(
            (sum, item) => sum + item.amountCents,
            0
          )
          if (status === "open") {
            toReceiveCount += 1
            toReceiveCents += live
              .filter(item => item.status === "open")
              .reduce((sum, item) => sum + item.amountCents, 0)
          }
          if (live.some(item => item.status === "paid")) {
            receivedCount += 1
            receivedCents += live
              .filter(item => item.status === "paid")
              .reduce((sum, item) => sum + item.amountCents, 0)
          }
          return { ...tab, status, totalCents }
        })

        return reply.send({
          summary: {
            toReceive: { count: toReceiveCount, totalCents: toReceiveCents },
            received: { count: receivedCount, totalCents: receivedCents },
            byMethod,
            canceled,
          },
          tabs: result,
        })
      }
    )
  })
}
