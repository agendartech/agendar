import { Star } from "lucide-react"
import { Button } from "@/components/ui/button"
import { WhatsAppIcon } from "@/components/whatsapp-button"
import type { PublicEstablishment } from "@/http/public/get-public-establishment"
import { useSavedCustomer } from "@/lib/customer-session"
import { maskPhone } from "@/lib/masks"
import { cn } from "@/lib/utils"
import { CustomerProfileMenu } from "./customer-profile-menu"
import { CustomerSearch } from "./customer-search"
import { SaveToHomeScreen } from "./save-to-home-screen"

export function EstablishmentHeader({
  establishment,
  slug,
}: {
  establishment: PublicEstablishment
  slug: string
}) {
  const saved = useSavedCustomer(slug)

  return (
    <div
      className={cn(
        "relative flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 sm:p-6 bg-background",
        saved && "pt-12 sm:pt-12"
      )}
    >
      <CustomerProfileMenu
        slug={slug}
        className="absolute right-4 top-2 sm:right-6"
      />
      <div className="flex w-full items-center gap-3 sm:w-auto sm:gap-4">
        <img
          src={establishment.logoUrl ?? ""}
          alt={establishment.name}
          className="size-15 rounded-2xl object-cover opacity-80"
        />
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-semibold text-foreground">
            {establishment.name}
          </h1>

          <span className="block truncate text-sm text-muted-foreground">
            {establishment.slug}
          </span>
          {experienceLabel(establishment.experienceTime) && (
            <p className="mt-1 flex w-fit items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 sm:text-xs">
              <Star className="size-3 fill-amber-500 text-amber-500" />
              {experienceLabel(establishment.experienceTime)}
            </p>
          )}
        </div>
        {establishment.phone && (
          <a
            href={whatsappLink(establishment.phone)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Falar com a loja no WhatsApp"
            className="ml-auto flex shrink-0 items-center gap-1.5 self-start rounded-full bg-[#25D366] px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap sm:px-3 sm:py-1.5 sm:text-xs text-white shadow-sm transition hover:brightness-95 sm:ml-4 sm:self-center"
          >
            <WhatsAppIcon className="size-3.5 sm:size-4" />
            {maskPhone(establishment.phone)}
          </a>
        )}
      </div>
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
        <CustomerSearch slug={slug} compact />
        <SaveToHomeScreen
          slug={slug}
          name={establishment.name}
          logoUrl={establishment.logoUrl}
        />
        <Button
          className="flex-1 sm:flex-none whitespace-nowrap"
          onClick={() => {
            const tabsElement = document.getElementById("tabs")
            if (tabsElement) {
              tabsElement.scrollIntoView({
                behavior: "smooth",
                block: "start",
              })
            }
          }}
        >
          Agendar agora
        </Button>
      </div>
    </div>
  )
}

/** "10" vira "10 anos de experiência"; texto livre aparece como está. */
function experienceLabel(value: string | null | undefined) {
  const text = value?.trim()
  if (!text || text === "0") return null
  if (/^\d+$/.test(text)) {
    return `${text} ${text === "1" ? "ano" : "anos"} de experiência`
  }
  return /experi/i.test(text) ? text : `${text} de experiência`
}

function whatsappLink(phone: string) {
  const digits = phone.replace(/\D/g, "")
  const full =
    digits.startsWith("55") && digits.length > 11 ? digits : `55${digits}`
  return `https://wa.me/${full}`
}
