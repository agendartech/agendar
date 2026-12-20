import { and, eq, gte, sql } from "drizzle-orm"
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
  }
) {
  const ids = new Set(input.items.map(item => item.productId))
  if (ids.size !== input.items.length) {
    throw new BadRequestError("Produto repetido na venda")
  }

  for (const item of input.items) {
    const [product] = await tx
      .update(products)
      .set({ stock: sql`${products.stock} - ${item.quantity}` })
      .where(
        and(
          eq(products.id, item.productId),
          eq(products.establishmentId, input.establishmentId),
          eq(products.active, true),
          gte(products.stock, item.quantity)
        )
      )
      .returning()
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
      paidAt: input.paid ? new Date() : null,
      saleDate: input.saleDate,
    })
  }
}
