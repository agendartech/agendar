import { api } from "@/lib/api-client"
import type { PhoneContact } from "@/lib/contacts"

export interface ImportCustomersResponse {
  created: number
  skipped: number
  invalid: number
}

export async function importCustomers(contacts: PhoneContact[]) {
  const { data } = await api.post<ImportCustomersResponse>(
    "/customers/import",
    { contacts }
  )
  return data
}
