import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { ChevronLeft, Loader2, Trash2 } from "lucide-react"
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
import {
  deleteProduct,
  getProduct,
  type ProductInput,
  updateProduct,
} from "@/http/products/products"
import { getErrorMessage } from "@/lib/error-message"
import { requireArea } from "@/lib/route-guards"
import { uploadImage } from "@/lib/upload-image"
import { ProductForm } from "../-components/product-form"

export const Route = createFileRoute("/app/products/$productId/")({
  beforeLoad: requireArea("produtos"),
  component: EditProduct,
})

function EditProduct() {
  const { productId } = Route.useParams()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const { data: product, isLoading } = useQuery({
    queryKey: ["products", productId],
    queryFn: () => getProduct(productId),
  })

  function done(message: string) {
    queryClient.invalidateQueries({ queryKey: ["products"] })
    toast.success(message)
    navigate({ to: "/app/products" })
  }

  const update = useMutation({
    mutationFn: async ({
      input,
      imageFile,
    }: {
      input: ProductInput
      imageFile: File | null | undefined
    }) => {
      // undefined mantém a foto atual; null tira a foto.
      let image: string | null | undefined
      if (imageFile) image = await uploadImage(imageFile, product?.image)
      else if (imageFile === null) image = null
      await updateProduct({ id: productId, ...input, image })
    },
    onSuccess: () => done("Produto atualizado!"),
    onError: error => toast.error(getErrorMessage(error)),
  })

  const remove = useMutation({
    mutationFn: () => deleteProduct(productId),
    onSuccess: () => done("Produto excluído"),
    onError: error => toast.error(getErrorMessage(error)),
  })

  return (
    <div className="p-6">
      <div className="flex items-center justify-between">
        <Button size="icon" variant="outline" asChild>
          <Link to="/app/products">
            <ChevronLeft />
          </Link>
        </Button>

        {product && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" size="sm" className="text-red-600">
                <Trash2 className="size-4" />
                Excluir
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Excluir {product.name}?</AlertDialogTitle>
                <AlertDialogDescription>
                  O produto sai do cadastro e da comanda. As vendas já feitas
                  continuam no histórico.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Voltar</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => remove.mutate()}
                  disabled={remove.isPending}
                >
                  Excluir
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      <div className="my-4">
        <h1 className="text-2xl font-bold text-foreground">Editar produto</h1>
        <p className="text-muted-foreground">Atualize preço, custo e estoque</p>
      </div>

      {isLoading || !product ? (
        <Loader2 className="size-6 animate-spin" />
      ) : (
        <ProductForm
          product={product}
          isPending={update.isPending}
          onSubmit={(input, imageFile) => update.mutate({ input, imageFile })}
        />
      )}
    </div>
  )
}
