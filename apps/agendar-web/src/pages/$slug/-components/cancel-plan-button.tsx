import { useMutation, useQueryClient } from "@tanstack/react-query"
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { cancelMyClubMembership, cancelMyPackage } from "@/http/public/club"
import { getErrorMessage } from "@/lib/error-message"
import { onlyNumbers } from "@/lib/utils"

/**
 * O cliente desiste, pelo link, de um pacote ou assinatura que ainda não
 * pagou. Agendamentos já feitos continuam marcados, pelo preço normal.
 */
export function CancelPlanButton({
  slug,
  phone,
  name,
  packageId,
}: {
  slug: string
  phone: string
  name: string
  // Sem packageId, cancela a assinatura.
  packageId?: string
}) {
  const queryClient = useQueryClient()
  const kind = packageId ? "pacote" : "assinatura"
  const cancel = useMutation({
    mutationFn: () =>
      packageId
        ? cancelMyPackage(slug, packageId, onlyNumbers(phone))
        : cancelMyClubMembership(slug, onlyNumbers(phone)),
    onSuccess: () => {
      toast.success(packageId ? "Pacote cancelado" : "Assinatura cancelada")
      queryClient.invalidateQueries({
        queryKey: ["public", packageId ? "packages" : "club", "me"],
      })
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="mt-2 border-destructive/40 text-destructive hover:text-destructive"
          disabled={cancel.isPending}
        >
          Cancelar {kind}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancelar {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Você ainda não pagou, então nada é cobrado. Se já agendou algum
            horário, ele continua marcado e o serviço sai pelo preço normal.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Voltar</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-white hover:bg-destructive/90"
            onClick={() => cancel.mutate()}
          >
            Cancelar {kind}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
