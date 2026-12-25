import { Bell, LogOut, Settings } from "lucide-react"
import React from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { askPermission, canAskPermission } from "@/lib/browser-alerts"
import {
  firstName,
  forgetCustomer,
  useRememberedCustomer,
} from "@/lib/customer-session"
import { maskPhone } from "@/lib/masks"
import { cn } from "@/lib/utils"

/**
 * "Olá, Maria" + engrenagem no canto do link do salão, para o cliente
 * identificado neste aparelho (como no PedeA). A engrenagem abre o perfil.
 */
export function CustomerProfileMenu({
  slug,
  className,
}: {
  slug: string
  className?: string
}) {
  const { saved, customer } = useRememberedCustomer(slug)
  const [open, setOpen] = React.useState(false)
  const [askAlerts, setAskAlerts] = React.useState(canAskPermission)

  if (!saved) return null

  const name = customer?.data.name || saved.name
  const rows = [
    ["Nome", name],
    ["Celular", maskPhone(saved.phone)],
    ["E-mail", customer?.data.email],
    ["Nascimento", customer?.data.birthDate],
  ].filter(([, value]) => value)

  return (
    <>
      <div className={cn("flex items-center gap-1", className)}>
        <span className="text-sm font-medium">
          Olá, {firstName(name) || "cliente"}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          title="Meu perfil"
          aria-label="Meu perfil"
          onClick={() => setOpen(true)}
        >
          <Settings className="size-4" />
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Meu perfil</DialogTitle>
            <DialogDescription>
              Seus dados neste estabelecimento. Para mudar algum, fale com a
              equipe.
            </DialogDescription>
          </DialogHeader>

          <dl className="divide-y rounded-md border text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 p-3">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-right font-medium">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="grid gap-2">
            {askAlerts && (
              <Button
                variant="outline"
                onClick={async () => {
                  await askPermission()
                  setAskAlerts(false)
                }}
              >
                <Bell className="size-4" />
                Receber avisos dos meus agendamentos
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => {
                forgetCustomer(slug)
                setOpen(false)
              }}
            >
              <LogOut className="size-4" />
              Sair (não é você?)
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
