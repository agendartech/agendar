import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { Pencil, Plus, Trash2 } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import {
  type AdminManager,
  deleteManager,
  getManagers,
  updateManager,
} from "@/http/admin/managers"
import { requireSuperadmin } from "@/lib/admin-route-guards"
import { ManagerDialog } from "./-components/manager-dialog"

export const Route = createFileRoute("/admin/managers")({
  beforeLoad: requireSuperadmin,
  component: AdminManagersPage,
})

const displayName = (manager: AdminManager) => manager.name ?? manager.email

function AdminManagersPage() {
  const queryClient = useQueryClient()
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<AdminManager | null>(null)
  const [deleting, setDeleting] = useState<AdminManager | null>(null)

  const {
    data: managers = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["admin", "managers"],
    queryFn: getManagers,
  })

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["admin", "managers"] })

  // Erros caem no toast global do QueryClient.
  const toggle = useMutation({
    mutationFn: updateManager,
    onSuccess: (_data, { active }) => {
      toast.success(active ? "Acesso ativado" : "Acesso desativado")
      return refresh()
    },
  })
  const remove = useMutation({
    mutationFn: deleteManager,
    onSuccess: () => {
      toast.success("Gestor removido")
      return refresh()
    },
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">Gestores</h2>
          <p className="text-sm text-muted-foreground">
            Veem a visão geral e os parceiros. Só você cadastra gestores.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus />
          Novo gestor
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-10">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : isError ? (
        <p className="text-sm text-destructive">
          Não foi possível carregar os gestores.
        </p>
      ) : managers.length === 0 ? (
        <p className="rounded-lg border py-10 text-center text-sm text-muted-foreground">
          Nenhum gestor cadastrado
        </p>
      ) : (
        <Card className="gap-0 divide-y py-0">
          {managers.map(manager => (
            <div
              key={manager.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"
            >
              <div className="min-w-0 flex-1 basis-56">
                <p className="truncate font-medium">{displayName(manager)}</p>
                {manager.name && (
                  <p className="truncate text-sm text-muted-foreground">
                    {manager.email}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Switch
                  checked={manager.active}
                  disabled={toggle.isPending}
                  onCheckedChange={active =>
                    toggle.mutate({ id: manager.id, active })
                  }
                  aria-label={`Acesso de ${displayName(manager)}`}
                />
                <span className="w-20 text-muted-foreground">
                  {manager.active ? "Ativo" : "Desativado"}
                </span>
              </div>
              <div className="ml-auto flex gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={`Editar ${displayName(manager)}`}
                  onClick={() => setEditing(manager)}
                >
                  <Pencil />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="text-destructive hover:text-destructive"
                  aria-label={`Remover ${displayName(manager)}`}
                  onClick={() => setDeleting(manager)}
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
          ))}
        </Card>
      )}

      {creating && <ManagerDialog onClose={() => setCreating(false)} />}
      {editing && (
        <ManagerDialog manager={editing} onClose={() => setEditing(null)} />
      )}
      {deleting && (
        <AlertDialog open onOpenChange={open => !open && setDeleting(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Remover {displayName(deleting)}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                O acesso ao painel acaba na hora. Para voltar, será preciso
                cadastrar de novo.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Voltar</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-white hover:bg-destructive/90"
                onClick={() => remove.mutate(deleting.id)}
              >
                Remover
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  )
}
