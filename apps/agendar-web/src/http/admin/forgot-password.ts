import { adminApi } from "@/lib/admin-api-client"

export async function adminForgotPassword(email: string) {
  await adminApi.post("/admin/forgot-password", { email })
}
