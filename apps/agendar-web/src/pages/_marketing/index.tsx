import { createFileRoute } from "@tanstack/react-router"

import { WhatsAppButton } from "@/components/whatsapp-button"
import { canonicalLink } from "@/lib/seo"
import { About } from "./-components/about"
import { FAQ } from "./-components/faq"
import { Features } from "./-components/features"
import { Footer } from "./-components/footer"
import { Hero } from "./-components/hero"
import { MarketingHeader } from "./-components/marketing-header"
import { Pricing } from "./-components/pricing"
import { TrainingVideos } from "./-components/training-videos"
import { WhyUse } from "./-components/why-use"

export const Route = createFileRoute("/_marketing/")({
  component: RouteComponent,
  // Mesmos textos do index.html.
  head: () => ({
    meta: [
      { title: "Agendar | Agendamento online para o seu negócio" },
      {
        name: "description",
        content:
          "Agenda online para o seu negócio: seus clientes marcam horário pelo link e você controla agenda, profissionais, comissões e financeiro. Teste grátis por 30 dias.",
      },
    ],
    links: [canonicalLink("/")],
  }),
})

function RouteComponent() {
  return (
    <div className="flex flex-col min-h-svh w-full">
      <MarketingHeader />

      <Hero />

      <div id="about">
        <About />
      </div>

      <div id="features">
        <Features />
      </div>

      <div id="why-use">
        <WhyUse />
      </div>

      <div id="pricing">
        <Pricing />
      </div>

      <div id="training-videos">
        <TrainingVideos />
      </div>

      <div id="faq">
        <FAQ />
      </div>

      <Footer />

      <WhatsAppButton />
    </div>
  )
}
