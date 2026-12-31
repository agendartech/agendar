import { api } from "../api-client"

export type EmployeeProfile = {
  id: string
  name: string
  email: string | null
  phone: string | null
  avatarUrl: string | null
  biography: string | null
}

export type EmployeeEstablishment = {
  id: string
  name: string
}

interface GetEmployeeProfileResponse {
  employee: EmployeeProfile
  establishment: EmployeeEstablishment
}

/** Lança o erro do axios: quem chama separa acesso vencido de falta de rede. */
export async function getEmployeeProfile() {
  const response = await api.get<GetEmployeeProfileResponse>("/employee/me")

  return response.data
}
