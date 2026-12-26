import { fastifyCors } from "@fastify/cors"
import fastifyJwt from "@fastify/jwt"
import { fastifySwagger } from "@fastify/swagger"
import { fastifySwaggerUi } from "@fastify/swagger-ui"
import { fastify } from "fastify"
import fastifyRawBody from "fastify-raw-body"
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod"
import { env } from "@/env"
import { startAppointmentReminders } from "@/jobs/appointment-reminders"
import { startBirthdayMessages } from "@/jobs/birthday-messages"
import { startOnlinePaymentsJob } from "@/jobs/online-payments"
import { adminRoutes } from "@/routes/admin"
import { adminForgotPassword } from "@/routes/admin/forgot-password"
import { adminLogin } from "@/routes/admin/login"
import { adminResetPassword } from "@/routes/admin/reset-password"
import { appointmentsRoutes } from "@/routes/appointments"
import { cashRegisterRoutes } from "@/routes/cash-register"
import { categoriesRoutes } from "@/routes/categories"
import { clubRoutes } from "@/routes/club"
import { publicClubRoutes } from "@/routes/club/public"
import { customerMessagesRoutes } from "@/routes/customer-messages"
import { customersRoutes } from "@/routes/customers"
import { dashboardRoutes } from "@/routes/dashboard"
import { employeeSelfRoutes } from "@/routes/employee"
import { employeeBlocksRoutes } from "@/routes/employee-blocks"
import { employeesRoutes } from "@/routes/employees"
import { availabilityRoutes } from "@/routes/establishment-availability"
import { establishmentsRoutes } from "@/routes/establishments"
import { expensesRoutes } from "@/routes/expenses"
import { loyaltyProgramsRoutes } from "@/routes/loyalty-programs"
import { onlinePaymentsRoutes } from "@/routes/online-payments"
import { publicOnlinePaymentsRoutes } from "@/routes/online-payments/public"
import { mercadoPagoWebhook } from "@/routes/online-payments/webhook"
import { packagesRoutes } from "@/routes/packages"
import { partnerRoutes } from "@/routes/partner"
import { planRoutes } from "@/routes/plans"
import { productsRoutes } from "@/routes/products"
import { publicProductsRoutes } from "@/routes/products/public"
import { productSalesRoutes } from "@/routes/products/sales"
import { publicRoutes } from "@/routes/public"
import { pushRoutes } from "@/routes/push"
import { fcmRoutes } from "@/routes/push/fcm"
import { servicesRoutes } from "@/routes/services"
import { subscriptionRoutes } from "@/routes/subscription"
import { stripeWebhook } from "@/routes/subscription/stripe-webhook"
import { ensureAdminFromEnv } from "@/utils/ensure-admin"
import { errorHandler } from "@/utils/error-handler"
import { startScheduleEvents } from "@/utils/schedule-events"

const isProduction = env.NODE_ENV === "production"

const app = fastify({
  // Só confia no proxy da rede interna (Traefik do Coolify), para `request.ip`
  // ser o do cliente.
  trustProxy: ["loopback", "linklocal", "uniquelocal"],
  logger: {
    level: "info",
    // pino-pretty é devDependency: registrar o transport em produção quebra
    // o boot em instalações sem devDependencies.
    ...(isProduction
      ? {}
      : {
          transport: {
            target: "pino-pretty",
            options: { colorize: true },
          },
        }),
  },
})
app.setSerializerCompiler(serializerCompiler)
app.setValidatorCompiler(validatorCompiler)

app.register(fastifyCors, {
  origin: env.CORS_ORIGINS,
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
})

app.register(fastifyJwt, {
  secret: env.JWT_SECRET,
})

app.register(fastifySwagger, {
  openapi: {
    openapi: "3.0.1",
    info: {
      title: "Worqui",
      version: "1.0.0",
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
      },
    },
  },

  transform: jsonSchemaTransform,
})
app.register(fastifyRawBody, {
  field: "rawBody",
  global: false,
  encoding: false,
  runFirst: true,
})

// Lista todas as rotas: só no ambiente local.
if (!isProduction) {
  app.register(fastifySwaggerUi, {
    routePrefix: "/docs",
  })
}

app.get("/health", async () => {
  return { message: "OK" }
})
app.get("/", async () => {
  return { message: "Hello World" }
})

app.setErrorHandler(errorHandler)
app.register(stripeWebhook)
app.register(mercadoPagoWebhook)
app.register(planRoutes)
app.register(customersRoutes)
app.register(customerMessagesRoutes)
app.register(appointmentsRoutes)
app.register(subscriptionRoutes)
app.register(partnerRoutes)

app.register(categoriesRoutes)
app.register(dashboardRoutes)
app.register(employeeBlocksRoutes)
app.register(availabilityRoutes)
app.register(establishmentsRoutes)
app.register(loyaltyProgramsRoutes)
app.register(packagesRoutes)
app.register(employeesRoutes)
app.register(employeeSelfRoutes)
app.register(adminLogin)
app.register(adminForgotPassword)
app.register(adminResetPassword)
app.register(servicesRoutes)
app.register(productsRoutes)
app.register(productSalesRoutes)
app.register(publicRoutes, { prefix: "/public" })
app.register(publicClubRoutes, { prefix: "/public" })
app.register(publicProductsRoutes, { prefix: "/public" })
app.register(publicOnlinePaymentsRoutes, { prefix: "/public" })
app.register(clubRoutes)
app.register(onlinePaymentsRoutes)
app.register(cashRegisterRoutes)
app.register(expensesRoutes)
app.register(pushRoutes)
app.register(fcmRoutes)
app.register(adminRoutes, { prefix: "/admin" })
app.listen({ port: env.PORT, host: "0.0.0.0" }).then(() => {
  ensureAdminFromEnv().catch(err => app.log.error(err))
  console.log("HTTP server running!")
  startAppointmentReminders(app.log)
  startBirthdayMessages(app.log)
  startOnlinePaymentsJob(app.log)
  startScheduleEvents(app.log)
})
