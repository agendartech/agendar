import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import { z } from "zod"
import { PasswordInput } from "@/components/password-input"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import {
  type AdminManager,
  createManager,
  updateManager,
} from "@/http/admin/managers"

const createSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome"),
  email: z.email("Informe um e-mail válido"),
  password: z.string().min(8, "Use pelo menos 8 caracteres").max(100),
})
// Ao editar, senha em branco mantém a atual.
const editSchema = createSchema.extend({
  password: createSchema.shape.password.or(z.literal("")),
})

type Inputs = z.infer<typeof createSchema>

/** Cadastra ou edita um gestor. O administrador define a senha. */
export function ManagerDialog({
  manager,
  onClose,
}: {
  manager?: AdminManager
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const form = useForm<Inputs>({
    resolver: zodResolver(manager ? editSchema : createSchema),
    defaultValues: {
      name: manager?.name ?? "",
      email: manager?.email ?? "",
      password: "",
    },
  })

  // Erros caem no toast global do QueryClient.
  const save = useMutation({
    mutationFn: ({ password, ...values }: Inputs) =>
      manager
        ? updateManager({
            id: manager.id,
            ...values,
            password: password || undefined,
          })
        : createManager({ ...values, password }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "managers"] })
      toast.success(manager ? "Gestor atualizado" : "Gestor cadastrado")
      onClose()
    },
  })

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{manager ? "Editar gestor" : "Novo gestor"}</DialogTitle>
          <DialogDescription>
            O gestor entra em {window.location.host}/admin com este e-mail e
            senha.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(values => save.mutate(values))}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nome</FormLabel>
                  <FormControl>
                    <Input autoComplete="off" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>E-mail</FormLabel>
                  <FormControl>
                    <Input type="email" autoComplete="off" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{manager ? "Nova senha" : "Senha"}</FormLabel>
                  <FormControl>
                    <PasswordInput
                      autoComplete="new-password"
                      placeholder={
                        manager
                          ? "Em branco, mantém a atual"
                          : "Pelo menos 8 caracteres"
                      }
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" className="w-full" disabled={save.isPending}>
              {save.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : manager ? (
                "Salvar"
              ) : (
                "Cadastrar gestor"
              )}
            </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
