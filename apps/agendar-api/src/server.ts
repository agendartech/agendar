import { fastifyCors } from "@fastify/cors"
import fastifyJwt from "@fastify/jwt"
import { fastifySwagger } from "@fastify/swagger"
import { fastifySwaggerUi } from "@fastify/swagger-ui"
import { eq } from "drizzle-orm"
import { fastify } from "fastify"
import fastifyRawBody from "fastify-raw-body"
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod"
import { db } from "@/db"
import { fcmTokens } from "@/db/schema"
import { env } from "@/env"
import { startAppointmentReminders } from "@/jobs/appointment-reminders"
import { adminRoutes } from "@/routes/admin"
import { adminForgotPassword } from "@/routes/admin/forgot-password"
import { adminLogin } from "@/routes/admin/login"
import { adminResetPassword } from "@/routes/admin/reset-password"
import { appointmentsRoutes } from "@/routes/appointments"
import { cashRegisterRoutes } from "@/routes/cash-register"
import { categoriesRoutes } from "@/routes/categories"
import { clubRoutes } from "@/routes/club"
import { publicClubRoutes } from "@/routes/club/public"
import { customersRoutes } from "@/routes/customers"
import { dashboardRoutes } from "@/routes/dashboard"
import { employeeSelfRoutes } from "@/routes/employee"
import { employeeBlocksRoutes } from "@/routes/employee-blocks"
import { employeesRoutes } from "@/routes/employees"
import { availabilityRoutes } from "@/routes/establishment-availability"
import { establishmentsRoutes } from "@/routes/establishments"
import { expensesRoutes } from "@/routes/expenses"
import { loyaltyProgramsRoutes } from "@/routes/loyalty-programs"
import { packagesRoutes } from "@/routes/packages"
import { partnerRoutes } from "@/routes/partner"
import { planRoutes } from "@/routes/plans"
import { productsRoutes } from "@/routes/products"
import { publicProductsRoutes } from "@/routes/products/public"
import { productSalesRoutes } from "@/routes/products/sales"
import { publicRoutes } from "@/routes/public"
import { pushRoutes } from "@/routes/push"
import { servicesRoutes } from "@/routes/services"
import { subscriptionRoutes } from "@/routes/subscription"
import { stripeWebhook } from "@/routes/subscription/stripe-webhook"
import { ensureAdminFromEnv } from "@/utils/ensure-admin"
import { errorHandler } from "@/utils/error-handler"

const isProduction = env.NODE_ENV === "production"

const app = fastify({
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

app.register(fastifySwaggerUi, {
  routePrefix: "/docs",
})

app.get("/health", async () => {
  return { message: "OK" }
})
app.get("/", async () => {
  return { message: "Hello World" }
})

app.setErrorHandler(errorHandler)
app.register(stripeWebhook)
app.register(planRoutes)
app.register(customersRoutes)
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
app.register(clubRoutes)
app.register(cashRegisterRoutes)
app.register(expensesRoutes)
app.register(pushRoutes)
app.register(adminRoutes, { prefix: "/admin" })
app.put("/fcm/register", async (request, reply) => {
  const { token, userId } = request.body as { token: string; userId: string }

  if (!token) return reply.status(400).send({ error: "Token ausente" })
  if (!userId) return reply.status(400).send({ error: "User ID ausente" })
  const existingToken = await db.query.fcmTokens.findFirst({
    where: eq(fcmTokens.userId, userId),
  })
  if (!existingToken) {
    await db.insert(fcmTokens).values({ userId, token })
  }
  if (existingToken && existingToken.token !== token) {
    await db
      .update(fcmTokens)
      .set({ token })
      .where(eq(fcmTokens.userId, userId))
  }
  return reply.status(204).send()
})
app.listen({ port: env.PORT, host: "0.0.0.0" }).then(() => {
  ensureAdminFromEnv().catch(err => app.log.error(err))
  console.log("HTTP server running!")
  startAppointmentReminders(app.log)
})
