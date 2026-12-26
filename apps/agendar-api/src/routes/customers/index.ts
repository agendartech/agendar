import type { FastifyInstance } from "fastify"
import { checkBonus } from "@/routes/customers/check-bonus"
import { checkCustomerActivePackage } from "@/routes/customers/check-customer-active-package"
import { createCustomer } from "@/routes/customers/create-customer"
import { deleteCustomer } from "@/routes/customers/delete-customer"
import { getCustomer } from "@/routes/customers/get-customer"
import { getCustomers } from "@/routes/customers/get-customers"
import { getAvailability } from "@/routes/customers/get-establishment-availability"
import { getLoyaltyByEstablishmentAndService } from "@/routes/customers/get-loyalty-by-establishment-and-service"
import { importCustomers } from "@/routes/customers/import-customers"
import { listCustomerAppointments } from "@/routes/customers/list-customer-appointments"
import { listCustomerLoyaltyPrograms } from "@/routes/customers/list-customer-loyalty-programs"
import { listCustomerPackages } from "@/routes/customers/list-customer-packages"
import { streamAvailability } from "@/routes/customers/stream-establishment-availability"
import { updateCustomer } from "@/routes/customers/update-customer"
import { verifyCustomerByPhone } from "@/routes/customers/verify-customer-by-phone"

export async function customersRoutes(app: FastifyInstance) {
  await getCustomer(app)
  await getCustomers(app)
  await deleteCustomer(app)
  await createCustomer(app)
  await importCustomers(app)
  await updateCustomer(app)
  await getAvailability(app)
  await streamAvailability(app)
  await listCustomerPackages(app)
  await verifyCustomerByPhone(app)
  await checkCustomerActivePackage(app)
  await checkBonus(app)
  await getLoyaltyByEstablishmentAndService(app)
  await listCustomerLoyaltyPrograms(app)
  await listCustomerAppointments(app)
}
