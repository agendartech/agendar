import { adminApi } from "@/lib/admin-api-client"

export async function adminResetPassword(token: string, password: string) {
  await adminApi.post("/admin/reset-password", { token, password })
}
