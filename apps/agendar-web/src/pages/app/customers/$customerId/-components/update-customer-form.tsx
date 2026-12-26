import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { Loader2 } from "lucide-react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import type z from "zod"
import { Button } from "@/components/ui/button"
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useAuth } from "@/hooks/use-auth"
import { deleteCustomer } from "@/http/customers/delete-customer"
import { updateCustomer } from "@/http/customers/update-customer"
import { canAccess } from "@/lib/employee-permissions"
import { WIDE_FORM } from "@/lib/form-layout"
import { maskCPF, maskDate, maskPhone } from "@/lib/masks"
import { formatIsoToDateBr } from "@/lib/utils"
import { type Customer, updateCustomerSchema } from "@/lib/validations/customer"

type Inputs = z.infer<typeof updateCustomerSchema>

export function UpdateCustomerForm({ customer }: { customer: Customer }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const form = useForm<Inputs>({
    resolver: zodResolver(updateCustomerSchema),
    defaultValues: {
      id: customer.id,
      name: customer.name,
      phoneNumber: maskPhone(customer?.phoneNumber ?? ""),
      birthDate: formatIsoToDateBr(customer?.birthDate ?? ""),
      email: customer.email ?? "",
      address: customer.address ?? "",
      cpf: maskCPF(customer.cpf ?? ""),
      city: customer.city ?? "",
      state: customer.state ?? "",
      notes: customer.notes ?? "",
      whatsappOptOut: customer.whatsappOptOut ?? null,
    },
  })

  const { mutateAsync, isPending } = useMutation({
    mutationFn: updateCustomer,
  })

  // O dono libera por profissional; a API confere de novo.
  const canDelete = canAccess(useAuth(), "excluir_clientes")
  const { mutateAsync: deleteCustomerMutate, isPending: deleteIsPending } =
    useMutation({
      mutationFn: deleteCustomer,
    })

  async function onSubmit(values: Inputs) {
    await mutateAsync({ ...values, id: customer.id })

    queryClient.invalidateQueries({ queryKey: ["customer", customer.id] })
    queryClient.invalidateQueries({ queryKey: ["customers"] })

    toast.success("Cliente atualizado com sucesso!")
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className={WIDE_FORM}
      >
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                Nome
                <span className="ml-1 text-xs font-normal text-red-600">
                  (obrigatório)
                </span>
              </FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="phoneNumber"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                Telefone
                <span className="ml-1 text-xs font-normal text-red-600">
                  (obrigatório)
                </span>
              </FormLabel>
              <FormControl>
                <Input
                  {...field}
                  onChange={e => field.onChange(maskPhone(e.target.value))}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="birthDate"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                Data de aniversário
                <span className="ml-1 text-xs font-normal text-red-600">
                  (opcional)
                </span>
              </FormLabel>
              <FormControl>
                <Input
                  {...field}
                  onChange={e => field.onChange(maskDate(e.target.value))}
                />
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
              <FormLabel>Email</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="cpf"
          render={({ field }) => (
            <FormItem>
              <FormLabel>CPF</FormLabel>
              <FormControl>
                <Input
                  maxLength={14}
                  {...field}
                  onChange={e => field.onChange(maskCPF(e.target.value))}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="city"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Cidade</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="state"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Estado</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="address"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Complemento</FormLabel>
              <FormControl>
                <Textarea {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="notes"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Anotações</FormLabel>
              <FormControl>
                <Textarea {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="whatsappOptOut"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Mensagens no WhatsApp</FormLabel>
              <Select
                value={field.value ?? "none"}
                onValueChange={value =>
                  field.onChange(value === "none" ? null : value)
                }
              >
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="none">Recebe todas</SelectItem>
                  <SelectItem value="birthday">
                    Só sobre os horários (sem aniversário)
                  </SelectItem>
                  <SelectItem value="all">Não recebe nenhuma</SelectItem>
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex flex-row gap-4">
          <Button type="submit" disabled={isPending}>
            Salvar
            {isPending ? (
              <Loader2 className="size-4 animate-spin ml-2" />
            ) : null}
          </Button>
          {canDelete && (
            <Button
              variant="destructive"
              type="button"
              disabled={deleteIsPending}
              onClick={async () => {
                if (
                  confirm(
                    "Tem certeza que deseja excluir este cliente? Os dados pessoais serão apagados e os agendamentos em aberto, a assinatura e os pacotes serão cancelados. Os valores já recebidos continuam nos relatórios."
                  )
                ) {
                  await deleteCustomerMutate(customer.id)

                  queryClient.invalidateQueries({ queryKey: ["customers"] })

                  toast.success("Cliente excluído com sucesso!")
                  navigate({ to: "/app/customers" })
                }
              }}
            >
              Excluir
              {deleteIsPending ? (
                <Loader2 className="size-4 animate-spin ml-2" />
              ) : null}
            </Button>
          )}
        </div>
      </form>
    </Form>
  )
}
