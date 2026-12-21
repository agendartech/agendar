import type { FastifyInstance } from "fastify"
import { adminAuth } from "@/middlewares/admin-auth"
import { listPartners } from "@/routes/admin/partners/list-partners"
import { createPlan } from "@/routes/admin/plans/create-plan"
import { listPlans } from "@/routes/admin/plans/list-plans"
import { updatePlanStatus } from "@/routes/admin/plans/update-plan-status"
import { getAdminOverview } from "@/routes/admin/reports/get-overview"
import { sendTestPushRoute } from "@/routes/admin/send-push-token"

export async function adminRoutes(app: FastifyInstance) {
  app.register(adminAuth)
  // await createAdmin(app)
  await listPartners(app)
  await createPlan(app)
  await updatePlanStatus(app)
  await listPlans(app)
  await sendTestPushRoute(app)
  await getAdminOverview(app)
}
