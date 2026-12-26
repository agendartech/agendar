/**
 * Acessos que o dono libera para cada profissional no cadastro, como no
 * PedeAí. "minha_agenda" e "meus_relatorios" mostram só os dados do próprio
 * profissional; nada vem marcado. As demais áreas valem para o salão todo.
 * "excluir_servicos" só acrescenta o cancelamento a quem já tem a agenda.
 * Cadastro de profissionais e permissões continua só do dono.
 */
export const EMPLOYEE_AREAS = [
  "minha_agenda",
  "agenda",
  "fechar_comanda",
  "excluir_servicos",
  "telefone_clientes",
  "bloquear_horarios",
  "meus_relatorios",
  "caixa",
  "clientes",
  "excluir_clientes",
  "vender_produtos",
  "produtos",
  "servicos",
  "assinaturas",
  "relatorios",
  "loja",
] as const
export type EmployeeArea = (typeof EMPLOYEE_AREAS)[number]

const APPOINTMENT_ROUTES = [
  "GET /establishments/appointments",
  "GET /establishments/appointments/recent",
  "GET /employees",
  "PATCH /partner/appointments/:id/done",
  // Ver o que já está na comanda; incluir ou tirar produto é outra área.
  "GET /products/sales/open",
]

// Concluir o atendimento recebendo o pagamento.
const CLOSE_TAB_ROUTES = [
  "PATCH /partner/appointments/:id/status",
  "POST /partner/appointments/close-tab",
]

const REMOVE_OPEN_SALE = "DELETE /products/sales/:id"
const PAY_OPEN_SALES = "POST /products/sales/pay"
const SALE_CUSTOMERS = "GET /products/sales/customers"

const REPORT_ROUTES = [
  "appointments-metrics",
  "average-ticket",
  "daily-revenue",
  "employee-commission",
  "employee-revenue",
  "employee-services",
  "monthly-services",
  "most-booked-services",
  "net-revenue",
  "product-sales",
  "services-by-employee",
  "top-payment-methods",
  "top-services",
].map(name => `GET /establishments/${name}`)

/**
 * Rotas de cada área: "MÉTODO /url" exata ou "* /prefixo" (qualquer método
 * em rotas que começam com o prefixo).
 */
const AREA_ROUTES: Record<EmployeeArea, string[]> = {
  // Sem agenda/caixa, a API filtra pelo próprio profissional.
  minha_agenda: APPOINTMENT_ROUTES,
  agenda: APPOINTMENT_ROUTES,
  fechar_comanda: CLOSE_TAB_ROUTES,
  // Cancelar na agenda e excluir na comanda são a mesma rota.
  excluir_servicos: ["PATCH /partner/appointments/:id/cancel"],
  // Não libera rota: sem ela o celular sai vazio ou mascarado.
  telefone_clientes: [],
  // As rotas recusam o bloqueio de outro profissional.
  bloquear_horarios: [
    "GET /employees/:id/blocks",
    "POST /employees/:id/blocks",
    "DELETE /blocks/:blockId",
    "GET /employees/:id/recurring-blocks",
    "POST /employees/:id/recurring-blocks",
    "DELETE /recurring-blocks/:blockId",
    // O bloqueio já vem com a abertura e o fechamento da loja.
    "GET /establishments/availability",
  ],
  meus_relatorios: ["GET /employee/earnings", "GET /employee/appointments"],
  caixa: [
    ...APPOINTMENT_ROUTES,
    ...CLOSE_TAB_ROUTES,
    "* /cash-register",
    REMOVE_OPEN_SALE,
    PAY_OPEN_SALES,
  ],
  clientes: [
    "GET /customers",
    "POST /customers",
    "GET /customers/:id",
    "PUT /customers/:id",
    "POST /customers/import",
  ],
  excluir_clientes: ["DELETE /customers/:id"],
  // Produto novo na comanda também passa por aqui (close-tab.ts).
  vender_produtos: [
    "GET /products/for-sale",
    "POST /products/sales",
    "GET /products/sales/open",
    SALE_CUSTOMERS,
    REMOVE_OPEN_SALE,
    PAY_OPEN_SALES,
  ],
  // Só cadastro e estoque: vender é "vender_produtos".
  produtos: [
    "GET /products",
    "POST /products",
    "GET /products/:id",
    "PUT /products/:id",
    "DELETE /products/:id",
  ],
  servicos: ["* /services", "* /categories"],
  // A busca de cliente da venda também serve para incluir assinante.
  assinaturas: ["* /club", SALE_CUSTOMERS],
  relatorios: REPORT_ROUTES,
  loja: [
    "PUT /establishments",
    "* /establishments/availability",
    "* /availability",
  ],
}

export function sanitizeAreas(areas: readonly string[] | null | undefined) {
  return EMPLOYEE_AREAS.filter(area => areas?.includes(area))
}

export function employeeCanAccess(
  areas: readonly string[] | null | undefined,
  method: string,
  url: string
) {
  return sanitizeAreas(areas).some(area =>
    AREA_ROUTES[area].some(rule => {
      if (rule.startsWith("* ")) {
        const prefix = rule.slice(2)
        return url === prefix || url.startsWith(`${prefix}/`)
      }
      return rule === `${method} ${url}`
    })
  )
}

/** Dono (sem lista de permissões) sempre pode. */
export function canSellProducts(areas: readonly string[] | undefined) {
  return !areas || areas.includes("vender_produtos")
}

/**
 * Celular do cliente. Quem tem "clientes" já vê e edita o cadastro. Dono (sem
 * lista de permissões) sempre vê.
 */
export function canSeeCustomerPhone(areas: readonly string[] | undefined) {
  return (
    !areas || areas.includes("telefone_clientes") || areas.includes("clientes")
  )
}

/** Só o final, para distinguir clientes de mesmo nome. */
export function maskCustomerPhone(phone: string) {
  return `•••• ${phone.slice(-4)}`
}

/** Com agenda ou caixa, o profissional trabalha com a agenda do salão todo. */
export function seesWholeSalon(areas: readonly string[] | null | undefined) {
  const list = sanitizeAreas(areas)
  return list.includes("agenda") || list.includes("caixa")
}
