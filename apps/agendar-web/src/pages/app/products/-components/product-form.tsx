import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { useState } from "react"
import { useForm } from "react-hook-form"
import z from "zod"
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
import { MaskInput } from "@/components/ui/mask-input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import type { Product, ProductInput } from "@/http/products/products"
import { WIDE_FORM } from "@/lib/form-layout"
import {
  cn,
  convertCentsToUnmasked,
  convertUnmaskedToCents,
  formatPriceFromCents,
} from "@/lib/utils"

const productFormSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome do produto"),
  description: z.string().optional(),
  price: z
    .string()
    .refine(
      value => Number(convertUnmaskedToCents(value)) > 0,
      "Informe o preço de venda"
    ),
  cost: z.string(),
  stock: z
    .string()
    .regex(/^\d+$/, "Use um número inteiro, ex: 10")
    .refine(value => Number(value) <= 100000, "Estoque muito alto"),
  active: z.boolean(),
})

type Inputs = z.infer<typeof productFormSchema>

const required = (
  <span className="ml-1 text-xs font-normal text-red-600">(obrigatório)</span>
)

export function ProductForm({
  product,
  isPending,
  onSubmit,
}: {
  product?: Product
  isPending: boolean
  /** imageFile: foto nova escolhida (undefined = manter, null = tirar). */
  onSubmit: (input: ProductInput, imageFile: File | null | undefined) => void
}) {
  const [imageFile, setImageFile] = useState<File | null | undefined>()

  const form = useForm<Inputs>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      name: product?.name ?? "",
      description: product?.description ?? "",
      price: product ? convertCentsToUnmasked(product.price) : "",
      cost: product ? convertCentsToUnmasked(product.cost) : "",
      stock: product ? String(product.stock) : "0",
      active: product?.active ?? true,
    },
  })

  const priceCents = Number(convertUnmaskedToCents(form.watch("price")))
  const costCents = Number(convertUnmaskedToCents(form.watch("cost")))
  const profitCents = priceCents - costCents
  const margin =
    priceCents > 0 ? Math.round((profitCents / priceCents) * 100) : null

  function handleSubmit(values: Inputs) {
    onSubmit(
      {
        name: values.name.trim(),
        description: values.description?.trim() || null,
        price: convertUnmaskedToCents(values.price),
        cost: convertUnmaskedToCents(values.cost),
        stock: Number(values.stock),
        active: values.active,
      },
      imageFile
    )
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(handleSubmit)}
        className={cn(WIDE_FORM, "space-y-6")}
      >
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Nome{required}</FormLabel>
              <FormControl>
                <Input placeholder="Ex: Pomada modeladora" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormItem>
          <FormLabel>Foto do produto</FormLabel>
          <div className="flex justify-start">
            <LogoUploader
              value={imageFile ?? null}
              imageUrl={imageFile === null ? null : product?.image}
              onChange={setImageFile}
            />
          </div>
          {product?.image && imageFile === undefined && (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto w-fit p-0 text-red-600"
              onClick={() => setImageFile(null)}
            >
              Remover foto
            </Button>
          )}
        </FormItem>

        <div className="grid grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="price"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Preço de venda{required}</FormLabel>
                <FormControl>
                  <MaskInput
                    mask="currency"
                    currency="BRL"
                    locale="pt-BR"
                    inputMode="decimal"
                    value={field.value}
                    onValueChange={(_masked, unmasked) =>
                      field.onChange(unmasked)
                    }
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="cost"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Custo</FormLabel>
                <FormControl>
                  <MaskInput
                    mask="currency"
                    currency="BRL"
                    locale="pt-BR"
                    inputMode="decimal"
                    value={field.value}
                    onValueChange={(_masked, unmasked) =>
                      field.onChange(unmasked)
                    }
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        {priceCents > 0 && (
          <p className="text-sm text-muted-foreground">
            Lucro por unidade:{" "}
            <span
              className={
                profitCents < 0
                  ? "font-medium text-red-600"
                  : "font-medium text-green-600"
              }
            >
              {formatPriceFromCents(String(profitCents))}
            </span>
            {margin !== null && ` (${margin}% do preço de venda)`}
          </p>
        )}

        <FormField
          control={form.control}
          name="stock"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Estoque (unidades){required}</FormLabel>
              <FormControl>
                <Input inputMode="numeric" {...field} />
              </FormControl>
              <FormDescription>
                Baixa sozinho quando o produto é vendido na comanda.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Descrição</FormLabel>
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
            <FormItem className="flex items-center justify-between rounded-md border p-3">
              <div>
                <FormLabel>Disponível para venda</FormLabel>
                <FormDescription>
                  Desligado, o produto não aparece na comanda.
                </FormDescription>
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

        <Button type="submit" disabled={isPending}>
          Salvar
          {isPending && <Loader2 className="ml-2 size-4 animate-spin" />}
        </Button>
      </form>
    </Form>
  )
}
