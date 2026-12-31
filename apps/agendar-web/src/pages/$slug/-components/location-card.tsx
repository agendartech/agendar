import { MapPin } from "lucide-react"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"

/** Cartão "Localização" do link, com "Ver no Maps" na linha do título. */
export function LocationCard({
  address,
  googleMapsLink,
  className,
}: {
  address: string | null | undefined
  googleMapsLink: string | null | undefined
  className?: string
}) {
  return (
    <Card className={cn("gap-2 border-border bg-card p-4", className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="size-4 text-muted-foreground" />
          <h4 className="font-semibold text-card-foreground">Localização</h4>
        </div>
        {googleMapsLink && (
          <a
            href={googleMapsLink}
            target="_blank"
            rel="noopener noreferrer"
            className="flex shrink-0 items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-medium text-foreground transition hover:bg-muted"
          >
            <GoogleMapsIcon className="size-4" />
            Ver no Maps
          </a>
        )}
      </div>
      {address && (
        <p className="text-sm text-balance text-muted-foreground">{address}</p>
      )}
    </Card>
  )
}

/** Alfinete colorido no estilo do Google Maps. */
function GoogleMapsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#1A73E8"
        d="M14.45 2.4A7.2 7.2 0 0 0 4.8 6.2l4.06 3.42a3.2 3.2 0 0 1 4.62-3.9z"
      />
      <path
        fill="#EA4335"
        d="M4.8 6.2A7.17 7.17 0 0 0 4.8 12l4.06-2.38a3.2 3.2 0 0 1 0-.02z"
      />
      <path
        fill="#4285F4"
        d="M12 5.2a3.2 3.2 0 0 1 3.2 3.2 3.2 3.2 0 0 1-.3 1.36l4.1 2.42A7.2 7.2 0 0 0 14.45 2.4l-.97 3.3c-.47-.32-.96-.5-1.48-.5z"
      />
      <path
        fill="#FBBC04"
        d="M8.86 9.62 4.8 12c.86 2.04 2.3 3.82 3.7 5.5l5.56-6.6a3.2 3.2 0 0 1-5.2-1.28z"
      />
      <path
        fill="#34A853"
        d="M14.06 10.9 8.5 17.5c1.36 1.62 2.62 3.2 3.5 4.9 1.8-3.47 5.6-6.42 7-9.94l-4.1-2.42a3.2 3.2 0 0 1-.84.86z"
      />
    </svg>
  )
}
