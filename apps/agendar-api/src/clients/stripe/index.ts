import Stripe from "stripe"
import { env } from "@/env"
export const stripe = new Stripe(
  // Sem chave, as chamadas ao Stripe falham, mas a API sobe.
  env.STRIPE_SECRET_KEY ?? "sk_test_ausente",
  {
    apiVersion: "2025-08-27.basil",
  }
)

export * from "./create-plan"
export * from "./update-plan-status"
