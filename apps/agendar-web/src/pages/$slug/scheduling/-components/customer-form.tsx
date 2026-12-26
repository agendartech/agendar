import { zodResolver } from "@hookform/resolvers/zod"
import React from "react"
import { useForm } from "react-hook-form"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { customerVerify } from "@/http/public/customer-verify"
import { maskDate, maskPhone } from "@/lib/masks"
import { cn, onlyNumbers } from "@/lib/utils"
import {
  type CreateCustomerRequest,
  type CustomerSignupMode,
  customerSchemaFor,
} from "@/lib/validations/customer"

export interface CreateCustomerFormProps {
  onSubmit: (values: CreateCustomerRequest) => void
  formRef?: React.Ref<any>
  establishmentSlug: string
  serviceId?: string
  packageId?: string
  onPackageAvailable?: (hasPackage: boolean) => void
  /** Dados já conhecidos (cliente lembrado no aparelho ou voltando do resumo). */
  defaultValues?: Partial<CreateCustomerRequest>
  /** Configuração da loja; simplificado pede só nome, telefone e nascimento. */
  signupMode?: CustomerSignupMode
  /** A equipe marca pelo cliente: nascimento não trava o agendamento. */
  staff?: boolean
}

export function CreateCustomerForm({
  onSubmit,
  formRef,
  establishmentSlug,
  packageId,
  onPackageAvailable,
  defaultValues,
  signupMode,
  staff = false,
}: CreateCustomerFormProps) {
  const full = signupMode === "full"
  // "DD/MM" do nascimento que a loja já tem. Com ele o campo aparece preenchido
  // e não é enviado: a API mantém a data do cadastro.
  const [savedBirthday, setSavedBirthday] = React.useState<string | null>(null)
  const form = useForm<CreateCustomerRequest>({
    resolver: zodResolver(
      customerSchemaFor(staff || savedBirthday ? "full" : signupMode)
    ),
    defaultValues: {
      name: "",
      birthDate: "",
      phoneNumber: "",
      email: "",
      cpf: "",
      notes: "",
      state: "",
      city: "",
      address: "",
      ...defaultValues,
    },
  })

  React.useImperativeHandle(formRef, () => ({
    submit: () => form.handleSubmit(onSubmit)(),
    getValues: () => form.getValues(),
  }))

  // A tela vem rolada dos horários: volta ao primeiro campo.
  const formElementRef = React.useRef<HTMLFormElement>(null)
  React.useEffect(() => {
    formElementRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    })
  }, [])

  const debounceRef = React.useRef<NodeJS.Timeout | null>(null)

  function showSavedBirthday(dayMonth: string | null | undefined) {
    if (!dayMonth) return
    setSavedBirthday(dayMonth)
    form.setValue("birthDate", "")
    form.clearErrors("birthDate")
  }

  // Voltando do resumo, o celular já vem preenchido: busca o nascimento de novo.
  React.useEffect(() => {
    const numbers = onlyNumbers(form.getValues("phoneNumber"))
    if (numbers.length < 11 || form.getValues("birthDate")) return
    customerVerify(numbers, establishmentSlug, packageId)
      .then(verified => {
        if (onlyNumbers(form.getValues("phoneNumber")) !== numbers) return
        showSavedBirthday(verified.birthDayMonth)
      })
      .catch(() => null)
  }, [])

  async function handlePhoneChange(value: string) {
    const masked = maskPhone(value)
    form.setValue("phoneNumber", masked)
    // Outro número pode ser outra pessoa.
    setSavedBirthday(null)

    const numbers = onlyNumbers(masked)

    if (numbers.length >= 11) {
      if (debounceRef.current) clearTimeout(debounceRef.current)

      debounceRef.current = setTimeout(async () => {
        // Telefone novo responde 404: segue com o formulário em branco.
        const verified = await customerVerify(
          numbers,
          establishmentSlug,
          packageId
        ).catch(() => null)
        if (!verified) return
        if (onlyNumbers(form.getValues("phoneNumber")) !== numbers) return

        // Sem login a API devolve só o nome e o dia/mês do nascimento.
        form.setValue("name", verified.name ?? "")
        form.setValue("phoneNumber", maskPhone(verified.phoneNumber))
        showSavedBirthday(verified.birthDayMonth)

        if (onPackageAvailable && verified.hasPackageAvailable !== undefined) {
          onPackageAvailable(verified.hasPackageAvailable)
        }
      }, 500)
    }
  }

  return (
    <Form {...form}>
      <form
        ref={formElementRef}
        onSubmit={form.handleSubmit(onSubmit)}
        className={cn(
          "scroll-mt-4 space-y-4",
          staff &&
            "lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0"
        )}
      >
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
                  placeholder="(XX) XXXXX-XXXX"
                  {...field}
                  onChange={e => handlePhoneChange(e.target.value)}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                {full ? "Nome" : "Nome completo"}
                <span className="ml-1 text-xs font-normal text-red-600">
                  (obrigatório)
                </span>
              </FormLabel>
              <FormControl>
                <Input placeholder="Nome completo" {...field} />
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
                Data de Nascimento
                {!savedBirthday && (
                  <span className="ml-1 text-xs font-normal text-red-600">
                    {full || staff ? "(opcional)" : "(obrigatório)"}
                  </span>
                )}
              </FormLabel>
              <FormControl>
                <Input
                  placeholder="DD/MM/AAAA"
                  {...field}
                  value={savedBirthday ? `${savedBirthday}/••••` : field.value}
                  readOnly={!!savedBirthday}
                  onChange={e => field.onChange(maskDate(e.target.value))}
                />
              </FormControl>
              {savedBirthday && (
                <p className="text-xs text-muted-foreground">
                  Já está no cadastro. O ano fica oculto por segurança.
                </p>
              )}
              <FormMessage />
            </FormItem>
          )}
        />

        {full && (
          <>
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>E-mail</FormLabel>
                  <FormControl>
                    <Input placeholder="exemplo@email.com" {...field} />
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
                    <Input placeholder="000.000.000-00" {...field} />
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
                  <FormLabel>Observações</FormLabel>
                  <FormControl>
                    <Textarea placeholder="Notas sobre o cliente" {...field} />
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
                    <Input placeholder="ES" {...field} />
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
                    <Input placeholder="Vila Velha" {...field} />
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
                  <FormLabel>Endereço</FormLabel>
                  <FormControl>
                    <Input placeholder="Rua, número, bairro" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </>
        )}
      </form>
    </Form>
  )
}
