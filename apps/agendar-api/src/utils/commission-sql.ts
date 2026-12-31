import { sql } from "drizzle-orm"
import { appointments } from "@/db/schema"

/**
 * Comissão do atendimento, em reais: o valor pago (ou a base gravada, na
 * assinatura e no pacote) vezes o percentual gravado na conclusão. Usar em
 * toda consulta de comissão, para os relatórios baterem.
 */
export const commissionSql = sql`COALESCE(${appointments.commissionBase}, ${appointments.paymentAmount}, 0) * COALESCE(${appointments.commissionRate}, 0)`
