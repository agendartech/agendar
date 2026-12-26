import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { Loader2 } from "lucide-react"
import React from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import type z from "zod"
import { EmployeeColorPicker } from "@/components/employee-color-picker"
import { EmployeeSalaryField } from "@/components/employee-salary-field"
import LogoUploader from "@/components/logo-uploader"
import { Button } from "@/components/ui/button"
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useUpdateEmployee } from "@/hooks/use-employees"
import { deleteEmployee } from "@/http/employees/delete-employee"
import { WIDE_FORM } from "@/lib/form-layout"
import { maskPhone } from "@/lib/masks"
import { queryKeys } from "@/lib/query-keys"
import { uploadImage } from "@/lib/upload-image"
import { convertCentsToUnmasked, convertUnmaskedToCents } from "@/lib/utils"
import {
  type Employee,
  updateEmployeeSchema,
} from "@/lib/validations/employees"

type Inputs = z.infer<typeof updateEmployeeSchema>

export function UpdateEmployeeForm({ employee }: { employee: Employee }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [isLoading, setIsLoading] = React.useState(false)
  const [imageFile, setImageFile] = React.useState<File | null>(null)

  const form = useForm<Inputs>({
    resolver: zodResolver(updateEmployeeSchema),
    defaultValues: {
      id: employee.id,
      name: employee.name,
      phone: maskPhone(employee.phone ?? ""),
      email: employee.email,
      active: employee.active,
      address: employee.address,
      biography: employee.biography,
      color: employee.color,
      salary: employee.salary ? convertCentsToUnmasked(employee.salary) : "",
    },
  })

  const { mutateAsync, isPending } = useUpdateEmployee()

  const { mutateAsync: deleteServiceMutate, isPending: deleteIsPending } =
    useMutation({
      mutationFn: deleteEmployee,
    })

  async function onSubmit(values: Inputs) {
    setIsLoading(true)
    let image: string | undefined

    if (imageFile) {
      const imageUrl = await uploadImage(imageFile)

      image = imageUrl
    } else {
      image = employee.avatarUrl
    }

    const { password, ...rest } = values
    try {
      await mutateAsync({
        ...rest,
        ...(password ? { password } : {}),
        avatarUrl: image,
        salary: convertUnmaskedToCents(values.salary ?? ""),
        id: employee.id,
      })

      toast.success("Profissional atualizado com sucesso!")
    } finally {
      setIsLoading(false)
    }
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
              <FormLabel>Nome</FormLabel>
              <FormControl>
                <Input {...field} />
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
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Nova Senha</FormLabel>
              <FormControl>
                <Input
                  type="password"
                  placeholder="Deixe vazio para manter a atual"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="phone"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Telefone</FormLabel>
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
          name="salary"
          render={({ field }) => (
            <EmployeeSalaryField
              value={field.value ?? ""}
              onChange={field.onChange}
            />
          )}
        />

        <FormItem>
          <FormLabel>Imagem do profissional</FormLabel>
          <FormControl>
            <div className="flex justify-start">
              <LogoUploader
                value={imageFile}
                imageUrl={employee.avatarUrl ?? null}
                onChange={setImageFile}
              />
            </div>
          </FormControl>
          <FormMessage />
        </FormItem>

        <FormField
          control={form.control}
          name="color"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Cor do profissional</FormLabel>
              <FormControl>
                <EmployeeColorPicker
                  value={field.value ?? employee.color}
                  onChange={field.onChange}
                />
              </FormControl>
              <FormDescription>
                Identifica o profissional na agenda e nos agendamentos.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="biography"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Biografia</FormLabel>
              <FormControl>
                <Textarea {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="active"
          render={({ field }) => (
            <FormItem>
              <div className="space-y-0.5">
                <FormLabel>Status - Ativo/Desativado</FormLabel>
              </div>
              <FormControl>
                <Switch
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              </FormControl>
            </FormItem>
          )}
        />

        <div className="flex flex-row gap-4">
          <Button type="submit" disabled={isPending || isLoading}>
            Salvar
            {isPending || isLoading ? (
              <Loader2 className="size-4 animate-spin ml-2" />
            ) : null}
          </Button>
          <Button
            variant="destructive"
            type="button"
            disabled={deleteIsPending || isLoading}
            onClick={async () => {
              if (
                confirm(
                  "Tem certeza que deseja excluir este funcionário? Os atendimentos já feitos continuam nos relatórios e os agendamentos em aberto serão cancelados."
                )
              ) {
                await deleteServiceMutate(employee.id)

                queryClient.invalidateQueries({ queryKey: ["employees"] })
                queryClient.invalidateQueries({
                  queryKey: queryKeys.expenses,
                })

                toast.success("Profissional excluído com sucesso!")

                navigate({ to: "/app/employees" })
              }
            }}
          >
            Excluir
            {deleteIsPending || isLoading ? (
              <Loader2 className="size-4 animate-spin ml-2" />
            ) : null}
          </Button>
        </div>
      </form>
    </Form>
  )
}
