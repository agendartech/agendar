import { eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import type { ZodTypeProvider } from "fastify-type-provider-zod"
import z from "zod"
import { db } from "@/db"
import { establishments } from "@/db/schema"
import { env } from "@/env"

/** Nome que cabe embaixo do ícone: palavras inteiras até 20 letras. */
export function shortName(name: string) {
  if (name.length <= 20) return name
  let short = ""
  for (const word of name.split(/\s+/)) {
    const next = short ? `${short} ${word}` : word
    if (next.length > 20) break
    short = next
  }
  return short || name.slice(0, 20)
}

function findEstablishment(slug: string) {
  return db.query.establishments.findFirst({
    where: eq(establishments.slug, slug),
    columns: { name: true, slug: true, logoUrl: true, about: true },
  })
}

const webUrl = () => env.FRONTEND_URL.replace(/\/+$/, "")

function manifestIcons(src: string) {
  return [192, 512].map(size => ({
    src,
    sizes: `${size}x${size}`,
    purpose: "any",
  }))
}

/**
 * Manifesto do app web de cada estabelecimento: permite ao cliente salvar o
 * link de agendamento na tela inicial do celular, com o nome e a logo do salão.
 */
export async function getEstablishmentManifest(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/:slug/manifest.webmanifest",
    {
      schema: {
        tags: ["Public"],
        summary: "Manifesto para salvar o link do estabelecimento no celular",
        params: z.object({ slug: z.string() }),
        querystring: z.object({ cliente: z.string().optional() }),
      },
    },
    async (request, reply) => {
      const { slug } = request.params
      // Celular do cliente já identificado no Safari: o atalho abre com ele,
      // porque no iPhone o atalho não enxerga os dados salvos pelo Safari.
      const customerPhone = (request.query.cliente ?? "").replace(/\D/g, "")

      const establishment = await findEstablishment(slug)

      if (!establishment) {
        return reply
          .status(404)
          .send({ message: "Estabelecimento não encontrado" })
      }

      const web = webUrl()
      const start = `${web}/${establishment.slug}`
      const icon = establishment.logoUrl || `${web}/agendar-logo.png`

      return reply
        .header("content-type", "application/manifest+json; charset=utf-8")
        .header("cache-control", "public, max-age=300")
        .send({
          id: `/${establishment.slug}`,
          name: establishment.name,
          short_name: shortName(establishment.name),
          description:
            establishment.about ??
            `Agende seu horário em ${establishment.name}`,
          lang: "pt-BR",
          start_url:
            customerPhone.length >= 10 && customerPhone.length <= 11
              ? `${start}?cliente=${customerPhone}`
              : start,
          scope: `${start}`,
          display: "standalone",
          background_color: "#ffffff",
          theme_color: "#ffffff",
          icons: manifestIcons(icon),
        })
    }
  )

  app.withTypeProvider<ZodTypeProvider>().get(
    "/:slug/painel.webmanifest",
    {
      schema: {
        tags: ["Public"],
        summary:
          "Manifesto do atalho do painel, com o nome e a logo do estabelecimento",
        params: z.object({ slug: z.string() }),
      },
    },
    async (request, reply) => {
      const establishment = await findEstablishment(request.params.slug)

      if (!establishment) {
        return reply
          .status(404)
          .send({ message: "Estabelecimento não encontrado" })
      }

      const web = webUrl()

      return reply
        .header("content-type", "application/manifest+json; charset=utf-8")
        .header("cache-control", "public, max-age=300")
        .send({
          // O mesmo id de `/app.webmanifest`: é o mesmo app no celular.
          id: "/app",
          name: establishment.name,
          short_name: shortName(establishment.name),
          description: `Painel de ${establishment.name}`,
          lang: "pt-BR",
          start_url: `${web}/app`,
          scope: `${web}/`,
          display: "standalone",
          background_color: "#ffffff",
          theme_color: "#1a1b3a",
          icons: manifestIcons(
            establishment.logoUrl || `${web}/app-icon.png?v=2`
          ),
        })
    }
  )
}
