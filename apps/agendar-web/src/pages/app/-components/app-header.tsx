import { useQueryClient } from "@tanstack/react-query"
import { Link, useLocation, useNavigate } from "@tanstack/react-router"
import {
  ArrowUp,
  ChevronLeft,
  ExternalLink,
  LogOut,
  Monitor,
  Moon,
  Settings,
  ShieldCheck,
  Store,
  Sun,
  Trash2,
} from "lucide-react"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SUPPORT_WHATSAPP_URL,
  WhatsAppIcon,
} from "@/components/whatsapp-button"
import { useAuth } from "@/hooks/use-auth"
import { useEstablishment } from "@/hooks/use-establishment"
import { useSubscription } from "@/hooks/use-subscription"
import { clearToken } from "@/lib/auth"
import { inStoreApp, sendToStoreApp } from "@/lib/store-app"

/**
 * Topo do painel no formato do PedeA: "Olá, Nome" de quem está logado ao
 * lado do "Fale com o Agendar" (WhatsApp) e da engrenagem; fora do início,
 * também o voltar para o início. A engrenagem reúne loja, plano, tema e sair
 * (o que antes ficava no menu lateral).
 */
export function AppHeader() {
  const { pathname } = useLocation()
  const isHome = pathname === "/app" || pathname === "/app/"
  const { role, partner, employee } = useAuth()
  const fullName = (role === "employee" ? employee : partner)?.name ?? ""
  const firstName = fullName.trim().split(/\s+/)[0]

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-1 border-b bg-background/95 px-4 backdrop-blur">
      {isHome ? (
        <span />
      ) : (
        <Button variant="ghost" className="-ml-3 gap-1 px-2" asChild>
          <Link to="/app">
            <ChevronLeft className="size-5" />
            Início
          </Link>
        </Button>
      )}
      <div className="flex min-w-0 items-center gap-1">
        {firstName && (
          <span className="truncate text-base">
            Olá, <span className="font-semibold">{firstName}</span>
          </span>
        )}
        <Button
          variant="ghost"
          className="shrink-0 gap-1 px-1 has-[>svg]:px-1 sm:gap-2 sm:has-[>svg]:px-2"
          asChild
        >
          <a
            href={SUPPORT_WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <WhatsAppIcon className="size-6 text-[#25D366]" />
            {/* Em duas linhas no celular, para caber ao lado do nome. */}
            <span className="text-left text-[11px] leading-tight sm:text-sm">
              Fale com <br className="sm:hidden" />o Agendar
            </span>
          </a>
        </Button>
        <SettingsMenu />
      </div>
    </header>
  )
}

function SettingsMenu() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { role, partner, employee } = useAuth()
  const { establishment } = useEstablishment()
  const { currentSubscription } = useSubscription()
  const { setTheme } = useTheme()
  const isEmployee = role === "employee"
  const user = isEmployee ? employee : partner

  function logout() {
    queryClient.clear()
    clearToken()
    if (inStoreApp) {
      sendToStoreApp({ type: "sign-out" })
      return
    }
    navigate({ to: "/login", replace: true, search: { redirect: undefined } })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Configurações">
          <Settings className="size-6" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="font-normal">
          <p className="truncate font-medium">{user?.name}</p>
          {user?.email && (
            <p className="truncate text-xs text-muted-foreground">
              {user.email}
            </p>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {!isEmployee && (
          <>
            <DropdownMenuItem asChild>
              <Link to="/app/store">
                <Store />
                Minha loja
              </Link>
            </DropdownMenuItem>
            {establishment?.slug && (
              <DropdownMenuItem asChild>
                <a
                  href={`/${establishment.slug}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink />
                  Ver meu link de agendamento
                </a>
              </DropdownMenuItem>
            )}
            {!inStoreApp && (
              <DropdownMenuItem
                onClick={() => navigate({ to: "/", href: "/#plans" })}
              >
                <ArrowUp />
                <span className="flex-1">Plano</span>
                <span className="truncate text-xs text-muted-foreground">
                  {currentSubscription?.plan.name}
                </span>
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuLabel className="text-xs text-muted-foreground">
          Tema
        </DropdownMenuLabel>
        <DropdownMenuItem onClick={() => setTheme("light")}>
          <Sun />
          Claro
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("dark")}>
          <Moon />
          Escuro
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("system")}>
          <Monitor />
          Igual ao celular
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {inStoreApp && (
          <DropdownMenuItem asChild>
            <a href="/privacidade" target="_blank" rel="noreferrer">
              <ShieldCheck />
              Política de privacidade
            </a>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem variant="destructive" onClick={logout}>
          <LogOut />
          Sair
        </DropdownMenuItem>
        {/* A Apple e o Google exigem a exclusão dentro do aplicativo. */}
        {inStoreApp && !isEmployee && (
          <DropdownMenuItem
            variant="destructive"
            onClick={() => sendToStoreApp({ type: "delete-account" })}
          >
            <Trash2 />
            Excluir conta
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
