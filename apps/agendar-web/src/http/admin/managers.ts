import { adminApi } from "@/lib/admin-api-client"

export interface AdminManager {
  id: string
  name: string | null
  email: string
  active: boolean
  createdAt: string
}

export interface AdminManagerInput {
  name: string
  email: string
  password: string
}

export async function getManagers() {
  const response = await adminApi.get<{ managers: AdminManager[] }>(
    "/admin/managers"
  )
  return response.data.managers
}

export async function createManager(input: AdminManagerInput) {
  await adminApi.post("/admin/managers", input)
}

export async function updateManager({
  id,
  ...input
}: { id: string; active?: boolean } & Partial<AdminManagerInput>) {
  await adminApi.patch(`/admin/managers/${id}`, input)
}

export async function deleteManager(id: string) {
  await adminApi.delete(`/admin/managers/${id}`)
}
