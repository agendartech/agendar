import { z } from "zod"

const envSchema = z.object({
  PORT: z.coerce.number().default(3333),
  DATABASE_URL: z.string(),
  JWT_SECRET: z.string(),
  // Chaves de servicos externos sao opcionais: sem elas a API sobe e so o
  // recurso correspondente (pagamento, push, email) fica desligado.
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PORTAL_CONFIG_ID: z.string().optional(),
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  FIREBASE_SERVICE_ACCOUNT_KEY_ENCODED_JSON: z.string().optional(),
  // Bucket do Firebase Storage. Opcional: se ausente, o Admin SDK fica sem
  // bucket padrao (hoje nada na API usa Storage, so messaging).
  FIREBASE_STORAGE_BUCKET: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  RESEND_EMAIL: z.string(),
  // Endereco de contato exibido nos templates de email. Cai no RESEND_EMAIL
  // quando nao definido.
  SUPPORT_EMAIL: z.string().optional(),
  FRONTEND_URL: z.string().default("http://localhost:3000"),
  // Origens extras liberadas no CORS, separadas por vírgula
  // (previews da Vercel, domínio customizado). O FRONTEND_URL já entra sozinho.
  CORS_ORIGINS: z.string().optional(),
  // Z-API (opcional)
  // Web Push: sem as chaves, a API gera e guarda em app_settings.
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),
  // Login do administrador do Agendar (/admin/login). Com os dois
  // preenchidos, a API cria (ou atualiza a senha) desse admin ao subir.
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
  // Mercado Pago: aplicação do Agendar que conecta a conta de cada loja. Sem
  // as chaves, o pagamento online não aparece para o dono.
  MERCADO_PAGO_CLIENT_ID: z.string().optional(),
  MERCADO_PAGO_CLIENT_SECRET: z.string().optional(),
  // "true": conecta as lojas em modo de teste (nada é cobrado de verdade).
  MERCADO_PAGO_TEST_MODE: z.string().optional(),
  // Só para testes automáticos com um Mercado Pago simulado.
  MERCADO_PAGO_API_URL: z.string().url().default("https://api.mercadopago.com"),
  // Só para testes automáticos com uma Z-API simulada.
  ZAPI_API_URL: z.string().url().default("https://api.z-api.io"),
  ZAPI_INSTANCE_ID: z.string().optional(),
  ZAPI_TOKEN: z.string().optional(),
  ZAPI_CLIENT_TOKEN: z.string().optional(),
})

const parsedEnv = envSchema.parse(process.env)

const missingKeys = [
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "FIREBASE_SERVICE_ACCOUNT_KEY_ENCODED_JSON",
  "RESEND_API_KEY",
] as const satisfies (keyof typeof parsedEnv)[]
for (const key of missingKeys) {
  if (!parsedEnv[key]) {
    console.warn(`[env] ${key} ausente: recurso desligado ate ser preenchida`)
  }
}

export const env = {
  ...parsedEnv,
  SUPPORT_EMAIL: parsedEnv.SUPPORT_EMAIL ?? parsedEnv.RESEND_EMAIL,
  CORS_ORIGINS: [
    parsedEnv.FRONTEND_URL,
    ...(parsedEnv.CORS_ORIGINS?.split(",") ?? []),
  ]
    .map(origin => origin.trim())
    .filter(Boolean),
  ZAPI:
    parsedEnv.ZAPI_INSTANCE_ID &&
    parsedEnv.ZAPI_TOKEN &&
    parsedEnv.ZAPI_CLIENT_TOKEN
      ? {
          instanceId: parsedEnv.ZAPI_INSTANCE_ID,
          token: parsedEnv.ZAPI_TOKEN,
          clientToken: parsedEnv.ZAPI_CLIENT_TOKEN,
        }
      : undefined,
}
