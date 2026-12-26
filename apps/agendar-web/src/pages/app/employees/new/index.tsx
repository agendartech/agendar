import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { ArrowUp, ChevronLeft, Loader2 } from "lucide-react"
import React from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import type z from "zod"
import { EmployeeColorPicker } from "@/components/employee-color-picker"
import { EmployeeSalaryField } from "@/components/employee-salary-field"
import LogoUploader from "@/components/logo-uploader"
import { PasswordInput } from "@/components/password-input"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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
import { Textarea } from "@/components/ui/textarea"
import { useSubscription } from "@/hooks/use-subscription"
import { createEmployee } from "@/http/employees/create-employee"
import { getEmployees } from "@/http/employees/get-employees"
import { getPlan } from "@/http/payments/get-plan"
import { getErrorMessage } from "@/lib/error-message"
import { WIDE_FORM } from "@/lib/form-layout"
import { maskPhone } from "@/lib/masks"
import { queryKeys } from "@/lib/query-keys"
import { requirePartner } from "@/lib/route-guards"
import { inStoreApp } from "@/lib/store-app"
import { uploadImage } from "@/lib/upload-image"
import { convertUnmaskedToCents, suggestEmployeeColor } from "@/lib/utils"
import { createEmployeeSchema } from "@/lib/validations/employees"

export const Route = createFileRoute("/app/employees/new/")({
  beforeLoad: requirePartner,
  component: NewEmployee,
})

type Inputs = z.infer<typeof createEmployeeSchema>

function NewEmployee() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const [isLoading, setIsLoading] = React.useState(false)
  const [imageFile, setImageFile] = React.useState<File | null>(null)

  const { currentSubscription } = useSubscription()

  const { data: employees } = useQuery({
    queryKey: ["employees"],
    queryFn: getEmployees,
  })

  const { data: plan, isLoading: planIsLoading } = useQuery({
    queryKey: queryKeys.plan(currentSubscription?.plan.id ?? ""),
    queryFn: () => getPlan(currentSubscription?.plan.id!),
    enabled: !!currentSubscription?.plan.id,
  })

  const totalEmployees = employees?.length ?? 0
  const maxEmployees = plan?.maximumProfessionalsIncluded ?? 1
  const hasReachedLimit = totalEmployees >= maxEmployees

  const form = useForm<Inputs>({
    resolver: zodResolver(createEmployeeSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      address: "",
      biography: "",
      phone: "",
      active: true,
      avatarUrl: "",
      color: suggestEmployeeColor(employees?.map(e => e.color) ?? []),
      permissions: [],
      salary: "",
    },
  })

  React.useEffect(() => {
    if (!employees || form.formState.dirtyFields.color) return
    form.setValue("color", suggestEmployeeColor(employees.map(e => e.color)))
  }, [employees, form])

  const { mutateAsync, isPending } = useMutation({
    mutationFn: createEmployee,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["employees"] })
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses })
    },
    onError: error => {
      setIsLoading(false)
      toast.error(getErrorMessage(error))
    },
  })

  async function onSubmit(values: Inputs) {
    setIsLoading(true)
    let image: string | undefined

    if (imageFile) {
      const imageUrl = await uploadImage(imageFile)

      image = imageUrl
    }

    const { employeeId } = await mutateAsync({
      ...values,
      salary: convertUnmaskedToCents(values.salary ?? ""),
      avatarUrl: image ?? "",
      active: true,
    })

    toast.success("Profissional cadastrado! Agora escolha os serviços dele.")
    // Continua o cadastro: serviços e depois permissões.
    navigate({
      href: `/app/employees/${employeeId}?tab=services&cadastro=1`,
    })
    setIsLoading(false)
  }

  if (planIsLoading) {
    return (
      <div className="p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-10 bg-muted rounded w-10" />
          <div className="h-8 bg-muted rounded w-64" />
          <div className="h-4 bg-muted rounded w-96" />
        </div>
      </div>
    )
  }

  if (hasReachedLimit) {
    return (
      <div className="p-6">
        <Button size="icon" variant="outline" asChild>
          <Link to="/app/employees">
            <ChevronLeft />
          </Link>
        </Button>

        <div className="my-4">
          <h1 className="text-2xl font-bold text-foreground">
            Adicionar um novo profissional
          </h1>
          <p className="text-muted-foreground">
            Adicione um novo profissional para sua loja
          </p>
        </div>

        <Alert variant="destructive" className="max-w-md lg:max-w-none">
          <AlertTitle>Limite de funcionários atingido</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>
              Você atingiu o limite de {maxEmployees} funcionário(s) permitidos
              no plano {currentSubscription?.plan.name}.
            </p>
            {!inStoreApp && (
              <>
                <p>
                  Para adicionar mais profissionais, faça o upgrade do seu plano
                  para uma opção que suporte mais funcionários.
                </p>
                <Button
                  className="w-full mt-2"
                  onClick={() => {
                    navigate({ to: "/", href: "/#plans" })
                  }}
                >
                  <ArrowUp className="h-4 w-4 mr-2" />
                  Fazer Upgrade de Plano
                </Button>
              </>
            )}
          </AlertDescription>
        </Alert>
      </div>
    )
  }

  return (
    <div className="p-6">
      <Button size="icon" variant="outline" asChild>
        <Link to="/app/employees">
          <ChevronLeft />
        </Link>
      </Button>

      <div className="my-4">
        <h1 className="text-2xl font-bold text-foreground">
          Adicionar um novo profissional
        </h1>
        <p className="text-muted-foreground">
          Adicione um novo profissional para sua loja
        </p>
      </div>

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
                <FormLabel>Nome*</FormLabel>
                <FormControl>
                  <Input {...field} />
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
                <FormLabel>Telefone*</FormLabel>
                <FormControl>
                  <Input
                    maxLength={15}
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
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Email*</FormLabel>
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
                <FormLabel>Senha de acesso*</FormLabel>
                <FormControl>
                  <PasswordInput {...field} />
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
                <LogoUploader value={imageFile} onChange={setImageFile} />
              </div>
            </FormControl>
            <FormMessage />
          </FormItem>

          <FormField
            control={form.control}
            name="color"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Cor do profissional*</FormLabel>
                <FormControl>
                  <EmployeeColorPicker
                    value={field.value}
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
            name="address"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Endereço</FormLabel>
                <FormControl>
                  <Textarea {...field} />
                </FormControl>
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

          <Button
            type="submit"
            className="ml-auto"
            disabled={isPending || isLoading}
          >
            Salvar
            {isPending || isLoading ? (
              <Loader2 className="size-4 animate-spin ml-2" />
            ) : null}
          </Button>
        </form>
      </Form>
    </div>
  )
}
