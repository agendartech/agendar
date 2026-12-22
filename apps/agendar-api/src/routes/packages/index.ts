import type { FastifyInstance } from "fastify"
import { associateItemsToPackage } from "@/routes/packages/associate-items-to-package"
import { createPackage } from "@/routes/packages/create-package"
import { deletePackage } from "@/routes/packages/delete-package"
import { getPackage } from "@/routes/packages/get-package"
import { getPackages } from "@/routes/packages/get-packages"
import { packagePurchasesRoutes } from "@/routes/packages/purchases"
import { updatePackage } from "@/routes/packages/update-package"
import { UpdatePackageStatus } from "@/routes/packages/update-package-status"

export async function packagesRoutes(app: FastifyInstance) {
  await getPackages(app)
  await getPackage(app)
  await updatePackage(app)
  await deletePackage(app)
  await UpdatePackageStatus(app)
  await createPackage(app)
  await associateItemsToPackage(app)
  await packagePurchasesRoutes(app)
}
