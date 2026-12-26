import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Check, Loader2, QrCode, Share2 } from "lucide-react"
import React from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import z from "zod"

import LogoUploader from "@/components/logo-uploader"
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
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { updateEstablishment } from "@/http/establishment/update-establishment"
import { downloadFile } from "@/lib/download-file"
import { WIDE_FORM } from "@/lib/form-layout"
import { isIphoneOrIpad } from "@/lib/home-screen"
import { maskPhone } from "@/lib/masks"
import { copyText, inStoreApp, shareFileInStoreApp } from "@/lib/store-app"
import { createStoreQrCode } from "@/lib/store-qr-code"
import { uploadImage } from "@/lib/upload-image"
import { slugify } from "@/lib/utils"
import {
  type Establishment,
  updateEstablishmentSchema,
} from "@/lib/validations/establishment"

// Nome e link que a API da a toda loja nova. O formulario mostra os campos
// vazios, com o exemplo so como marca d'agua, para o dono preencher.
const DEFAULT_NAME = "Nome da loja"
const DEFAULT_SLUG = /^nome-da-loja-[\w-]{4}$/

const updateStoreFormSchema = updateEstablishmentSchema.extend({
  name: z.string().trim().min(1, "Informe o nome da loja"),
  slug: z.string().min(1, "Informe o link da loja"),
})

type Inputs = z.infer<typeof updateStoreFormSchema>

const signupModes = [
  {
    value: "simple",
    label: "Cadastro simplificado",
    fields: "nome completo, telefone e data de nascimento",
  },
  {
    value: "full",
    label: "Cadastro completo",
    fields:
      "nome, telefone, data de nascimento, e-mail, CPF, cidade, estado, endereço e anotações",
  },
] as const

export function UpdateStoreForm({
  establishment,
}: {
  establishment: Establishment
}) {
  const queryClient = useQueryClient()

  const [isLoading, setIsLoading] = React.useState(false)
  const [bannerImageFile, setBannerImageFile] = React.useState<File | null>(
    null
  )
  const [logoImageFile, setLogoImageFile] = React.useState<File | null>(null)
  const [copied, setCopied] = React.useState(false)

  const form = useForm<Inputs>({
    resolver: zodResolver(updateStoreFormSchema),
    defaultValues: {
      id: establishment.id,
      name: establishment.name === DEFAULT_NAME ? "" : establishment.name,
      slug: DEFAULT_SLUG.test(establishment.slug) ? "" : establishment.slug,
      about: establishment.about ?? "",
      activeCustomers: establishment.activeCustomers ?? "",
      servicesPerformed: establishment.servicesPerformed ?? "",
      experienceTime: establishment.experienceTime ?? "",
      address: establishment.address ?? "",
      googleMapsLink: establishment.googleMapsLink ?? "",
      phone: maskPhone(establishment.phone ?? ""),
      theme: establishment.theme,
      customerSignupMode: establishment.customerSignupMode ?? "simple",
      packagesEnabled: establishment.packagesEnabled ?? false,
      productsEnabled: establishment.productsEnabled ?? false,
      clubEnabled: establishment.clubEnabled ?? false,
    },
  })

  const { mutate, isPending } = useMutation({
    mutationFn: updateEstablishment,
    onSuccess: () => {
      toast.success("Alterações salvas com sucesso!")
      queryClient.invalidateQueries({ queryKey: ["establishment"] })
      queryClient.invalidateQueries({ queryKey: ["club"] })
      queryClient.invalidateQueries({ queryKey: ["products"] })
      setIsLoading(false)
    },
    onError: (error: any) => {
      const errorMessage =
        error?.response?.data?.message || "Erro ao salvar alterações"
      toast.error(errorMessage)
      console.error(error)
      setIsLoading(false)
    },
  })

  const handleCopyLink = async () => {
    try {
      const storeUrl = `${window.location.origin}/${establishment.slug}`
      await copyText(storeUrl)
      setCopied(true)
      toast.success("Link da loja copiado!")
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error("Erro ao copiar link")
    }
  }

  const handleDownloadQrCode = async () => {
    // O QR Code vai impresso: só sai com o link definitivo, já salvo.
    if (
      DEFAULT_SLUG.test(establishment.slug) ||
      form.getValues("slug") !== establishment.slug
    ) {
      toast.error("Salve o link da loja antes de baixar o QR Code.")
      return
    }

    try {
      const file = createStoreQrCode({
        name: establishment.name,
        slug: establishment.slug,
        url: `${window.location.origin}/${establishment.slug}`,
      })

      if (inStoreApp) {
        await shareFileInStoreApp(file)
        return
      }

      // No iPhone o download não vai para as Fotos, e no atalho da tela de
      // início pode nem abrir: a lista de compartilhar tem "Salvar Imagem".
      if (isIphoneOrIpad() && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] })
        return
      }

      downloadFile(file)
      toast.success("QR Code baixado!")
    } catch (error) {
      // Fechar a lista sem escolher também cai aqui.
      if ((error as Error).name !== "AbortError") {
        toast.error("Não foi possível baixar o QR Code. Tente de novo.")
      }
    }
  }

  async function onSubmit(values: Inputs) {
    setIsLoading(true)

    try {
      let logoUrl: string | undefined
      let bannerUrl: string | undefined

      if (logoImageFile) {
        const logoImageUrl = await uploadImage(logoImageFile)

        logoUrl = logoImageUrl
      } else {
        logoUrl = establishment.logoUrl
      }

      if (bannerImageFile) {
        const logoImageUrl = await uploadImage(bannerImageFile)

        bannerUrl = logoImageUrl
      } else {
        bannerUrl = establishment.bannerUrl
      }

      mutate({
        ...values,
        id: establishment.id,
        logoUrl: logoUrl ?? undefined,
        bannerUrl: bannerUrl ?? undefined,
      })
    } catch (error: any) {
      const errorMessage =
        error?.response?.data?.message || "Erro ao fazer upload das imagens"
      toast.error(errorMessage)
      console.error(error)
      setIsLoading(false)
    }
  }

  const slugState = form.watch("slug")

  React.useEffect(() => {
    form.setValue("slug", slugify(slugState ?? ""))
  }, [slugState, form])

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className={WIDE_FORM}
      >
        <div className="grid grid-cols-2 gap-4">
          <FormItem>
            <FormLabel>Logo da loja</FormLabel>
            <FormControl>
              <div className="flex justify-start">
                <LogoUploader
                  value={logoImageFile}
                  imageUrl={establishment.logoUrl ?? null}
                  onChange={setLogoImageFile}
                />
              </div>
            </FormControl>
            <FormMessage />
          </FormItem>
          <FormItem>
            <FormLabel>Banner da loja</FormLabel>
            <FormControl>
              <div className="flex justify-start">
                <LogoUploader
                  value={bannerImageFile}
                  imageUrl={establishment.bannerUrl ?? null}
                  onChange={setBannerImageFile}
                />
              </div>
            </FormControl>
            <FormMessage />
          </FormItem>
        </div>

        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Nome do estabelecimento</FormLabel>
              <FormControl>
                <Input placeholder="Nome da loja" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="slug"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Link da loja</FormLabel>
              <FormControl>
                <div className="flex gap-2">
                  <Input placeholder="nome-da-loja" {...field} />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleCopyLink}
                    className="flex items-center gap-2 shrink-0"
                  >
                    {copied ? (
                      <>
                        <Check className="h-4 w-4" />
                        Copiado!
                      </>
                    ) : (
                      <>
                        <Share2 className="h-4 w-4" />
                        Copiar link
                      </>
                    )}
                  </Button>
                </div>
              </FormControl>
              <FormMessage />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleDownloadQrCode}
                >
                  <QrCode className="h-4 w-4" />
                  Baixar QR Code
                </Button>
                <p className="text-xs text-muted-foreground">
                  Imagem para imprimir ou postar. O cliente aponta a câmera e
                  abre o link da loja.
                </p>
              </div>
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
          name="about"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Sobre nós</FormLabel>
              <FormControl>
                <Textarea {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-4">
          <FormField
            control={form.control}
            name="activeCustomers"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Clientes ativos</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="servicesPerformed"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Serviços realizados</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="experienceTime"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Anos de experiência</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="googleMapsLink"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Link do Google Maps</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <p className="text-xs text-muted-foreground mt-1">
                Para obter: abra o <b>Google Maps</b>, busque pelo endereço da
                sua loja, clique em <b>Compartilhar</b> → <b>Copiar link</b> e
                cole aqui.
              </p>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="address"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Endereço da loja</FormLabel>
              <FormControl>
                <Textarea {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="customerSignupMode"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Cadastro de clientes</FormLabel>
              <div className="space-y-2" role="radiogroup">
                {signupModes.map(mode => (
                  <label
                    key={mode.value}
                    className="flex cursor-pointer items-start gap-3 rounded-md border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                  >
                    <input
                      type="radio"
                      name="customerSignupMode"
                      value={mode.value}
                      checked={(field.value ?? "simple") === mode.value}
                      onChange={() => field.onChange(mode.value)}
                      className="mt-1 size-4 accent-primary"
                    />
                    <span className="min-w-0 text-sm">
                      <span className="font-medium">{mode.label}:</span>{" "}
                      <span className="text-muted-foreground">
                        {mode.fields}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="space-y-3">
          <div>
            <h3 className="font-medium">O que a loja vende</h3>
            <p className="text-sm text-muted-foreground">
              Ligue o que a loja for usar. Ligado, aparece no painel e no link
              do cliente. Desligar não apaga nada.
            </p>
          </div>
          <FormField
            control={form.control}
            name="clubEnabled"
            render={({ field }) => (
              <FormItem className="flex items-start justify-between gap-4 rounded-md border p-3">
                <div className="space-y-1">
                  <FormLabel>Assinatura</FormLabel>
                  <p className="text-sm text-muted-foreground">
                    O cliente paga por mês e tem os serviços do plano inclusos.
                  </p>
                </div>
                <FormControl>
                  <Switch
                    checked={field.value ?? false}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="packagesEnabled"
            render={({ field }) => (
              <FormItem className="flex items-start justify-between gap-4 rounded-md border p-3">
                <div className="space-y-1">
                  <FormLabel>Pacotes de serviços</FormLabel>
                  <p className="text-sm text-muted-foreground">
                    O cliente compra várias sessões de uma vez e usa aos poucos.
                  </p>
                </div>
                <FormControl>
                  <Switch
                    checked={field.value ?? false}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="productsEnabled"
            render={({ field }) => (
              <FormItem className="flex items-start justify-between gap-4 rounded-md border p-3">
                <div className="space-y-1">
                  <FormLabel>Venda de produtos</FormLabel>
                  <p className="text-sm text-muted-foreground">
                    Pomada, shampoo e outros. O cliente vê no link e pede na
                    comanda.
                  </p>
                </div>
                <FormControl>
                  <Switch
                    checked={field.value ?? false}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </FormItem>
            )}
          />
        </div>

        <Button type="submit" disabled={isPending || isLoading}>
          Salvar
          {isPending || isLoading ? (
            <Loader2 className="size-4 animate-spin ml-2" />
          ) : null}
        </Button>
      </form>
    </Form>
  )
}
