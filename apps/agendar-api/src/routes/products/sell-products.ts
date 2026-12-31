import { and, eq, gte, inArray, sql } from "drizzle-orm"
import { productSales, products } from "@/db/schema"
import type { paymentTypeValues } from "@/db/schema/payment-type"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import type { DbTransaction } from "@/utils/appointment-conflicts"

export type SoldProduct = { productId: string; quantity: number }

/**
 * Baixa o estoque e grava as vendas, dentro da transação de quem chama
 * (comanda ou venda no balcão). A baixa é condicional: só passa se ainda
 * houver estoque, o que também segura duas vendas da última unidade.
 */
export async function sellProducts(
  tx: DbTransaction,
  input: {
    establishmentId: string
    items: SoldProduct[]
    customerId: string | null
    appointmentId?: string | null
    employeeId?: string | null
    paymentType: (typeof paymentTypeValues)[number]
    paid: boolean
    saleDate?: string
    /** false = só confere o estoque; a baixa fica para o pagamento. */
    takeStock?: boolean
  }
) {
  const takeStock = input.takeStock ?? true
  const ids = new Set(input.items.map(item => item.productId))
  if (ids.size !== input.items.length) {
    throw new BadRequestError("Produto repetido na venda")
  }

  for (const item of input.items) {
    const available = and(
      eq(products.id, item.productId),
      eq(products.establishmentId, input.establishmentId),
      eq(products.active, true),
      gte(products.stock, item.quantity)
    )
    const [product] = takeStock
      ? await tx
          .update(products)
          .set({ stock: sql`${products.stock} - ${item.quantity}` })
          .where(available)
          .returning()
      : await tx.select().from(products).where(available)
    if (!product) {
      const existing = await tx.query.products.findFirst({
        where: and(
          eq(products.id, item.productId),
          eq(products.establishmentId, input.establishmentId)
        ),
        columns: { name: true, stock: true, active: true },
      })
      if (!existing || !existing.active) {
        throw new BadRequestError("Produto não encontrado")
      }
      throw new BadRequestError(
        `Estoque insuficiente de ${existing.name} (restam ${existing.stock})`
      )
    }
    await tx.insert(productSales).values({
      establishmentId: input.establishmentId,
      productId: product.id,
      customerId: input.customerId,
      appointmentId: input.appointmentId ?? null,
      employeeId: input.employeeId ?? null,
      productName: product.name,
      quantity: item.quantity,
      unitPrice: product.price,
      unitCost: product.cost,
      paymentType: input.paymentType,
      paid: input.paid,
      stockTaken: takeStock,
      paidAt: input.paid ? new Date() : null,
      saleDate: input.saleDate,
    })
  }
}

/**
 * Recebe os itens em aberto na comanda do cliente. Os que ele mesmo lançou
 * pelo link público só baixam o estoque aqui, quando o salão confirma. Devolve
 * quantos itens foram pagos.
 */
export async function payOpenSales(
  tx: DbTransaction,
  input: {
    establishmentId: string
    customerId: string
    paymentType: (typeof paymentTypeValues)[number]
    appointmentId?: string
    saleDate?: string
  }
) {
  const paidSales = await tx
    .update(productSales)
    .set({
      paid: true,
      paidAt: new Date(),
      paymentType: input.paymentType,
      ...(input.appointmentId && { appointmentId: input.appointmentId }),
      ...(input.saleDate && { saleDate: input.saleDate }),
    })
    .where(
      and(
        eq(productSales.establishmentId, input.establishmentId),
        eq(productSales.customerId, input.customerId),
        eq(productSales.paid, false)
      )
    )
    .returning()

  const pending = paidSales.filter(sale => !sale.stockTaken)
  for (const sale of pending) {
    // Produto apagado depois do lançamento: não há estoque para baixar.
    if (!sale.productId) continue
    const [taken] = await tx
      .update(products)
      .set({ stock: sql`${products.stock} - ${sale.quantity}` })
      .where(
        and(eq(products.id, sale.productId), gte(products.stock, sale.quantity))
      )
      .returning({ id: products.id })
    if (!taken) {
      throw new BadRequestError(
        `Estoque insuficiente de ${sale.productName}. Tire o produto da comanda ou ajuste o estoque.`
      )
    }
  }
  if (pending.length > 0) {
    await tx
      .update(productSales)
      .set({ stockTaken: true })
      .where(
        inArray(
          productSales.id,
          pending.map(sale => sale.id)
        )
      )
  }
  return paidSales.length
}
