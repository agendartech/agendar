import { and, desc, eq, gt, lte } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { expenseAmounts, expenseKindValues, expenses } from "@/db/schema"
import { auth } from "@/middlewares/auth"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { addMonths, monthOf } from "@/utils/months"
import { centsToReais } from "@/utils/price"
import { establishmentHeaderSchema } from "@/utils/schemas/headers"
import { moneySchema } from "@/utils/schemas/money"
import { getExpensesReport } from "./get-report"

const day = z.string().date("Formato deve ser YYYY-MM-DD")
const name = z.string().trim().min(1, "Informe o nome da despesa").max(100)
const amount = moneySchema.refine(
  value => Number(value) > 0,
  "Informe o valor da despesa"
)

const namedAmount = z.object({ name: z.string(), amount: z.number() })
const expenseItem = namedAmount.extend({
  id: z.string().uuid(),
  kind: z.enum(expenseKindValues),
  startsOn: z.string(),
})

/**
 * Despesas do salão. Nenhuma rota daqui está liberada ao profissional
 * (utils/employee-permissions.ts): só o dono vê despesas e salários.
 */
export async function expensesRoutes(app: FastifyInstance) {
  await app.register(async app => {
    const typedApp = app.withTypeProvider<ZodTypeProvider>()
    typedApp.register(auth)

    typedApp.get(
      "/expenses",
      {
        schema: {
          tags: ["Expenses"],
          summary: "Despesas do período e lucro depois delas (centavos)",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          querystring: z.object({ startDate: day, endDate: day }),
          response: {
            200: z.object({
              revenue: z.number(),
              // As partes somam revenue.
              revenueBySource: z.object({
                services: z.number(),
                products: z.number(),
                subscriptions: z.number(),
                packages: z.number(),
              }),
              productCost: z.number(),
              fixed: z.array(expenseItem),
              variable: z.array(expenseItem),
              commissions: z.array(namedAmount),
              payroll: z.array(namedAmount),
              fixedTotal: z.number(),
              variableTotal: z.number(),
              commissionTotal: z.number(),
              payrollTotal: z.number(),
              total: z.number(),
              profit: z.number(),
            }),
          },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { startDate, endDate } = request.query
        if (endDate < startDate) {
          throw new BadRequestError(
            "endDate deve ser maior ou igual a startDate"
          )
        }
        return reply.send(
          await getExpensesReport(establishmentId, startDate, endDate)
        )
      }
    )

    typedApp.post(
      "/expenses",
      {
        schema: {
          tags: ["Expenses"],
          summary: "Lançar despesa fixa (todo mês) ou variável (um dia)",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          body: z.object({
            name,
            kind: z.enum(expenseKindValues),
            amount,
            // Variável: dia da despesa. Fixa: qualquer dia do primeiro mês.
            date: day,
          }),
          response: { 201: z.object({ id: z.string().uuid() }) },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { name, kind, amount, date } = request.body
        const expense = await db.transaction(async tx => {
          const [created] = await tx
            .insert(expenses)
            .values({
              establishmentId,
              name,
              kind,
              startsOn: kind === "fixed" ? monthOf(date) : date,
            })
            .returning({ id: expenses.id })
          await tx.insert(expenseAmounts).values({
            expenseId: created.id,
            month: monthOf(date),
            amount: centsToReais(amount),
          })
          return created
        })
        return reply.status(201).send(expense)
      }
    )

    typedApp.put(
      "/expenses/:id",
      {
        schema: {
          tags: ["Expenses"],
          summary: "Editar despesa",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            name,
            amount,
            // Variável: novo dia. Fixa: mês em que o valor muda.
            date: day,
            // Só da fixa: o valor vale só naquele mês ou dele em diante.
            scope: z.enum(["month", "onward"]).default("onward"),
          }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const { id } = request.params
        const { name, date, scope } = request.body
        const amount = centsToReais(request.body.amount)
        const month = monthOf(date)

        await db.transaction(async tx => {
          const [expense] = await tx
            .select()
            .from(expenses)
            .where(
              and(
                eq(expenses.id, id),
                eq(expenses.establishmentId, establishmentId)
              )
            )
            .for("update")
          if (!expense) throw new BadRequestError("Despesa não encontrada")

          if (expense.kind === "variable") {
            await tx
              .update(expenses)
              .set({ name, startsOn: date })
              .where(eq(expenses.id, id))
            await tx
              .update(expenseAmounts)
              .set({ month, amount })
              .where(eq(expenseAmounts.expenseId, id))
            return
          }

          if (
            month < expense.startsOn ||
            (expense.endMonth && month > expense.endMonth)
          ) {
            throw new BadRequestError("Esta despesa não vale neste mês")
          }
          await tx.update(expenses).set({ name }).where(eq(expenses.id, id))

          const [current] = await tx
            .select({ amount: expenseAmounts.amount })
            .from(expenseAmounts)
            .where(
              and(
                eq(expenseAmounts.expenseId, id),
                lte(expenseAmounts.month, month)
              )
            )
            .orderBy(desc(expenseAmounts.month))
            .limit(1)
          // Só o nome mudou: não mexe nos valores já lançados.
          if (current?.amount === amount) return

          if (scope === "onward") {
            await tx
              .delete(expenseAmounts)
              .where(
                and(
                  eq(expenseAmounts.expenseId, id),
                  gt(expenseAmounts.month, month)
                )
              )
          } else if (current) {
            // O mês seguinte volta ao valor de antes, se não tiver um próprio.
            await tx
              .insert(expenseAmounts)
              .values({
                expenseId: id,
                month: addMonths(month, 1),
                amount: current.amount,
              })
              .onConflictDoNothing()
          }
          await tx
            .insert(expenseAmounts)
            .values({ expenseId: id, month, amount })
            .onConflictDoUpdate({
              target: [expenseAmounts.expenseId, expenseAmounts.month],
              set: { amount },
            })
        })
        return reply.status(204).send(null)
      }
    )

    typedApp.delete(
      "/expenses/:id",
      {
        schema: {
          tags: ["Expenses"],
          summary: "Excluir despesa, ou encerrar a fixa a partir de um mês",
          security: [{ bearerAuth: [] }],
          headers: establishmentHeaderSchema,
          params: z.object({ id: z.string().uuid() }),
          querystring: z.object({
            // Só da fixa: para de repetir neste mês e mantém os anteriores.
            from: day.optional(),
          }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const { establishmentId } = await request.getCurrentEstablishmentId()
        const mine = and(
          eq(expenses.id, request.params.id),
          eq(expenses.establishmentId, establishmentId)
        )
        const expense = await db.query.expenses.findFirst({ where: mine })
        if (!expense) throw new BadRequestError("Despesa não encontrada")

        const from = request.query.from && monthOf(request.query.from)
        if (expense.kind === "fixed" && from && from > expense.startsOn) {
          await db
            .update(expenses)
            .set({ endMonth: addMonths(from, -1) })
            .where(mine)
        } else {
          await db.delete(expenses).where(mine)
        }
        return reply.status(204).send(null)
      }
    )
  })
}
