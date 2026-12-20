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
  Store,
  Sun,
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
import { useAuth } from "@/hooks/use-auth"
import { useEstablishment } from "@/hooks/use-establishment"
import { useSubscription } from "@/hooks/use-subscription"
import { clearToken } from "@/lib/auth"

/**
 * Topo do painel no formato do PedeA: "Olá, Nome" de quem está logado ao
 * lado da engrenagem; fora do início, também o voltar para o início. A engrenagem reúne loja, plano, tema e sair
 * (o que antes ficava no menu lateral).
 */
export function AppHeader() {
  const { pathname } = useLocation()
  const isHome = pathname === "/app" || pathname === "/app/"
  const { role, partner, employee } = useAuth()
  const fullName = (role === "employee" ? employee : partner)?.name ?? ""
  const firstName = fullName.trim().split(/\s+/)[0]

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b bg-background/95 px-4 backdrop-blur">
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
            <DropdownMenuItem
              onClick={() => navigate({ to: "/", href: "/#plans" })}
            >
              <ArrowUp />
              <span className="flex-1">Plano</span>
              <span className="truncate text-xs text-muted-foreground">
                {currentSubscription?.plan.name}
              </span>
            </DropdownMenuItem>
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
        <DropdownMenuItem variant="destructive" onClick={logout}>
          <LogOut />
          Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
