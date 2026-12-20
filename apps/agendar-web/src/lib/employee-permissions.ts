import type { AuthState } from "./router-context"

/**
 * Acessos que o dono libera para cada profissional, como no PedeAí.
 * "minha_agenda" e "meus_relatorios" mostram só os dados do próprio
 * profissional. Mesma lista da API (utils/employee-permissions.ts).
 */
export const EMPLOYEE_AREAS = [
  "minha_agenda",
  "agenda",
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

/** Marcadas no cadastro de um profissional novo. */
export const DEFAULT_EMPLOYEE_AREAS: EmployeeArea[] = [
  "minha_agenda",
  "meus_relatorios",
]

export const AREA_LABEL: Record<EmployeeArea, { label: string; hint: string }> =
  {
    minha_agenda: {
      label: "Minha agenda",
      hint: "Só os próprios atendimentos, com check-in e comanda",
    },
    meus_relatorios: {
      label: "Meus relatórios financeiros",
      hint: "Só os próprios atendimentos, faturamento e comissões",
    },
    agenda: {
      label: "Agenda de todos",
      hint: "Ver a agenda do salão, fazer check-in e comanda de qualquer profissional",
    },
    caixa: {
      label: "Caixa",
      hint: "Receber comandas, abrir e fechar o caixa",
    },
    clientes: { label: "Clientes", hint: "Ver e cadastrar clientes" },
    produtos: { label: "Produtos", hint: "Cadastro e estoque de produtos" },
    servicos: { label: "Serviços", hint: "Serviços, preços e categorias" },
    assinaturas: { label: "Assinaturas", hint: "Planos e assinantes do clube" },
    relatorios: {
      label: "Relatórios financeiros do salão",
      hint: "Faturamento, comissões e vendas de todos",
    },
    loja: { label: "Minha loja", hint: "Dados, link e horários da loja" },
  }

/** Dono pode tudo; profissional, o que o dono liberou. */
export function canAccess(
  auth: Pick<AuthState, "role" | "employee">,
  area: EmployeeArea
) {
  if (auth.role !== "employee") return true
  return auth.employee?.permissions?.includes(area) ?? false
}

/** Pelo menos uma das áreas. */
export function canAccessAny(
  auth: Pick<AuthState, "role" | "employee">,
  areas: EmployeeArea[]
) {
  return areas.some(area => canAccess(auth, area))
}
