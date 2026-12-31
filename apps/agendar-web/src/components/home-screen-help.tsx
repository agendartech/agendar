import { Menu, Share } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { HomeScreenMode } from "@/lib/home-screen"

/** Passo a passo para salvar o atalho quando o navegador não faz sozinho. */
export function HomeScreenHelp({
  mode,
  name,
  description,
  buttonLabel,
  open,
  onOpenChange,
}: {
  mode: HomeScreenMode | null
  name: string
  description: string
  /** Texto do botão que abriu esta ajuda, citado no passo a passo. */
  buttonLabel: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Salve {name} no seu celular</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {mode === "iphone" && (
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>
              Na barra de baixo do Safari, toque no botão de menu{" "}
              <Menu className="inline size-4 align-text-bottom" /> (as{" "}
              <strong>três linhas</strong> ao lado do endereço).
            </li>
            <li>
              Toque em <strong>Compartilhar</strong>{" "}
              <Share className="inline size-4 align-text-bottom" />.
            </li>
            <li>
              Role a lista e escolha <strong>Adicionar à Tela de Início</strong>
              . Se não aparecer, toque antes em <strong>Ver Mais</strong>.
            </li>
            <li>
              Toque em <strong>Adicionar</strong>.
            </li>
          </ol>
        )}
        {mode === "open-in-browser" && (
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>
              Toque nos <strong>três pontinhos</strong> no canto da tela.
            </li>
            <li>
              Escolha <strong>Abrir no navegador</strong> (Chrome ou Safari).
            </li>
            <li>
              No navegador, toque de novo em <strong>{buttonLabel}</strong>.
            </li>
          </ol>
        )}
        {mode === "menu" && (
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>
              Abra o menu do navegador (os <strong>três pontinhos</strong>).
            </li>
            <li>
              Escolha <strong>Adicionar à tela inicial</strong> ou{" "}
              <strong>Instalar app</strong>.
            </li>
            <li>Confirme.</li>
          </ol>
        )}
        <Button onClick={() => onOpenChange(false)}>Entendi</Button>
      </DialogContent>
    </Dialog>
  )
}
