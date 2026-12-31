import { api } from "@/lib/api-client"

/** Valores em centavos ("3500" = R$ 35,00), como nos serviços. */
export interface Product {
  id: string
  name: string
  description: string | null
  image: string | null
  price: string
  cost: string
  stock: number
  active: boolean
}

export type ProductForSale = Pick<
  Product,
  "id" | "name" | "image" | "price" | "stock"
>

export interface ProductInput {
  name: string
  description?: string | null
  image?: string | null
  price: string
  cost: string
  stock: number
  active: boolean
}

export async function getProducts() {
  const response = await api.get<Product[]>("/products")
  return response.data
}

export async function getProductsForSale() {
  const response = await api.get<ProductForSale[]>("/products/for-sale")
  return response.data
}

export async function getProduct(id: string) {
  const response = await api.get<Product>(`/products/${id}`)
  return response.data
}

export async function createProduct(input: ProductInput) {
  const response = await api.post<{ id: string }>("/products", input)
  return response.data
}

export async function updateProduct({
  id,
  ...input
}: Partial<ProductInput> & { id: string }) {
  await api.put(`/products/${id}`, input)
}

export async function deleteProduct(id: string) {
  await api.delete(`/products/${id}`)
}
