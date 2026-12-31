import type { FastifyInstance } from "fastify"
import { adminAuth, requireSuperadmin } from "@/middlewares/admin-auth"
import { createManager } from "@/routes/admin/managers/create-manager"
import { deleteManager } from "@/routes/admin/managers/delete-manager"
import { listManagers } from "@/routes/admin/managers/list-managers"
import { updateManager } from "@/routes/admin/managers/update-manager"
import { listPartners } from "@/routes/admin/partners/list-partners"
import { createPlan } from "@/routes/admin/plans/create-plan"
import { listPlans } from "@/routes/admin/plans/list-plans"
import { updatePlanStatus } from "@/routes/admin/plans/update-plan-status"
import { getAdminOverview } from "@/routes/admin/reports/get-overview"
import { sendTestPushRoute } from "@/routes/admin/send-push-token"

export async function adminRoutes(app: FastifyInstance) {
  app.register(adminAuth)
  await listPartners(app)
  await listPlans(app)
  await getAdminOverview(app)
  app.register(superadminRoutes)
}

/** Gestores só consultam o painel; o que altera algo fica aqui. */
async function superadminRoutes(app: FastifyInstance) {
  app.register(requireSuperadmin)
  await listManagers(app)
  await createManager(app)
  await updateManager(app)
  await deleteManager(app)
  await createPlan(app)
  await updatePlanStatus(app)
  await sendTestPushRoute(app)
}
