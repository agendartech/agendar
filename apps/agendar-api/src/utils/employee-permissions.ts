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
  "excluir_servicos",
  "meus_relatorios",
  "caixa",
  "clientes",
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
  "PATCH /partner/appointments/:id/status",
  "PATCH /partner/appointments/:id/done",
  "POST /partner/appointments/close-tab",
]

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
  // Cancelar na agenda e excluir na comanda são a mesma rota.
  excluir_servicos: ["PATCH /partner/appointments/:id/cancel"],
  meus_relatorios: ["GET /employee/earnings", "GET /employee/appointments"],
  caixa: [...APPOINTMENT_ROUTES, "* /cash-register"],
  clientes: ["* /customers"],
  produtos: ["* /products"],
  servicos: ["* /services", "* /categories"],
  assinaturas: ["* /club"],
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

/** Com agenda ou caixa, o profissional trabalha com a agenda do salão todo. */
export function seesWholeSalon(areas: readonly string[] | null | undefined) {
  const list = sanitizeAreas(areas)
  return list.includes("agenda") || list.includes("caixa")
}
