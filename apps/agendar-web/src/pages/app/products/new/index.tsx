import { useMutation, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { ChevronLeft } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { createProduct, type ProductInput } from "@/http/products/products"
import { getErrorMessage } from "@/lib/error-message"
import { requireArea } from "@/lib/route-guards"
import { uploadImage } from "@/lib/upload-image"
import { ProductForm } from "../-components/product-form"

export const Route = createFileRoute("/app/products/new/")({
  beforeLoad: requireArea("produtos"),
  component: NewProduct,
})

function NewProduct() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const { mutate, isPending } = useMutation({
    mutationFn: async ({
      input,
      imageFile,
    }: {
      input: ProductInput
      imageFile: File | null | undefined
    }) =>
      createProduct({
        ...input,
        image: imageFile ? await uploadImage(imageFile) : null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] })
      toast.success("Produto cadastrado!")
      navigate({ to: "/app/products" })
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  return (
    <div className="p-6">
      <Button size="icon" variant="outline" asChild>
        <Link to="/app/products">
          <ChevronLeft />
        </Link>
      </Button>

      <div className="my-4">
        <h1 className="text-2xl font-bold text-foreground">Novo produto</h1>
        <p className="text-muted-foreground">
          Cadastre um produto que o seu negócio vende
        </p>
      </div>

      <ProductForm
        isPending={isPending}
        onSubmit={(input, imageFile) => mutate({ input, imageFile })}
      />
    </div>
  )
}
