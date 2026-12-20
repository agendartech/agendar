import { api } from "@/lib/api-client"

export interface PublicProduct {
  id: string
  name: string
  description: string | null
  image: string | null
  /** Centavos. */
  price: string
  stock: number
}

export interface PublicTabItem {
  id: string
  productName: string
  image: string | null
  quantity: number
  /** Centavos. */
  unitPrice: string
}

export async function getPublicProducts(slug: string) {
  const response = await api.get<PublicProduct[]>(`/public/${slug}/products`)
  return response.data
}

export async function getMyProductsTab(slug: string, phone: string) {
  const response = await api.get<PublicTabItem[]>(
    `/public/${slug}/products/tab`,
    { params: { phone } }
  )
  return response.data
}

export async function addToMyTab(
  slug: string,
  input: {
    name: string
    phone: string
    items: { productId: string; quantity: number }[]
    date: string
  }
) {
  await api.post(`/public/${slug}/products/tab`, input)
}
