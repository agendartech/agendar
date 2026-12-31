import { LogOut, Settings, Smartphone } from "lucide-react"
import { HomeScreenHelp } from "@/components/home-screen-help"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { clearAdminToken } from "@/lib/admin-auth"
import { useSaveToHomeScreen } from "@/lib/home-screen"

const SHORTCUT_LABEL = "Salvar atalho neste celular"

/**
 * Engrenagem do topo do admin. É um menu, e não uma página, porque no iPhone o
 * atalho pode guardar o endereço aberto na hora de salvar.
 */
export function AdminSettingsMenu() {
  const { mode, save, helpOpen, setHelpOpen } = useSaveToHomeScreen()
  // No computador não há celular onde salvar.
  const canSave = mode !== null && navigator.maxTouchPoints > 0

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Configurações">
            <Settings className="size-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-60">
          {canSave && (
            <>
              <DropdownMenuItem className="py-3" onSelect={save}>
                <Smartphone />
                {SHORTCUT_LABEL}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem
            variant="destructive"
            className="py-3"
            onSelect={() => {
              clearAdminToken()
              window.location.href = "/admin/login"
            }}
          >
            <LogOut />
            Sair
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <HomeScreenHelp
        mode={mode}
        name="o painel do administrador"
        description="Fica um ícone na tela inicial que abre direto o painel do administrador."
        buttonLabel={SHORTCUT_LABEL}
        open={helpOpen}
        onOpenChange={setHelpOpen}
      />
    </>
  )
}
