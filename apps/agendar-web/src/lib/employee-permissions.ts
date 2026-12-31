import type { AuthState } from "./router-context"

/**
 * Acessos que o dono libera para cada profissional, como no PedeAí.
 * "minha_agenda" e "meus_relatorios" mostram só os dados do próprio
 * profissional. Mesma lista da API (utils/employee-permissions.ts).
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

export const AREA_LABEL: Record<EmployeeArea, { label: string; hint: string }> =
  {
    minha_agenda: {
      label: "Minha agenda",
      hint: "Só os próprios atendimentos: ver, incluir e marcar Pronto",
    },
    meus_relatorios: {
      label: "Meus relatórios financeiros",
      hint: "Só os próprios atendimentos, faturamento e comissões",
    },
    agenda: {
      label: "Agenda de todos",
      hint: "Ver, incluir e marcar Pronto nos atendimentos de qualquer profissional",
    },
    fechar_comanda: {
      label: "Fechar comanda e receber",
      hint: "Abrir a comanda na agenda e receber o pagamento. Já vem com Caixa",
    },
    telefone_clientes: {
      label: "Telefone dos clientes",
      hint: "Ver o telefone e chamar no WhatsApp. Já vem com Clientes",
    },
    bloquear_horarios: {
      label: "Bloquear os próprios horários",
      hint: "Folgas, almoço e compromissos, só na agenda dele",
    },
    excluir_servicos: {
      label: "Excluir serviços",
      hint: "Cancelar na agenda e excluir da comanda, sempre com motivo. Precisa de Minha agenda, Agenda de todos ou Caixa",
    },
    caixa: {
      label: "Caixa",
      hint: "Receber comandas, abrir e fechar o caixa",
    },
    clientes: { label: "Clientes", hint: "Ver, cadastrar e editar clientes" },
    excluir_clientes: {
      label: "Excluir clientes",
      hint: "Apagar o cadastro do cliente. Precisa de Clientes",
    },
    vender_produtos: {
      label: "Vender produtos",
      hint: "Vender no balcão e incluir ou tirar produtos da comanda",
    },
    produtos: {
      label: "Produtos",
      hint: "Cadastro e estoque. Para vender, marque Vender produtos",
    },
    servicos: { label: "Serviços", hint: "Serviços, preços e categorias" },
    assinaturas: { label: "Assinaturas", hint: "Planos e assinantes do clube" },
    relatorios: {
      label: "Relatórios financeiros do negócio",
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
