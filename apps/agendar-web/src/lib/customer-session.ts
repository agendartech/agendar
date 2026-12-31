import { useQuery } from "@tanstack/react-query"
import React from "react"
import { customerVerify } from "@/http/public/customer-verify"
import { maskPhone } from "@/lib/masks"
import { formatIsoToDateBr, onlyNumbers } from "@/lib/utils"
import type { CreateCustomerRequest } from "@/lib/validations/customer"

/**
 * "Login automático" do cliente no link público, como no PedeA: depois do
 * primeiro agendamento (ou da primeira consulta pelo telefone), o celular
 * fica salvo neste aparelho. Ao abrir o link de novo, o cliente já entra
 * identificado e não precisa preencher os dados outra vez.
 *
 * O cliente é identificado por telefone + estabelecimento, então a chave é
 * por slug. "Não é você?" apaga o registro.
 */

export interface SavedCustomer {
  phone: string
  name: string
}

const EVENT = "agendar:customer-session"
const key = (slug: string) => `agendar.customer.${slug}`

export function getSavedCustomer(slug: string): SavedCustomer | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(key(slug))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SavedCustomer>
    const phone = onlyNumbers(parsed.phone ?? "")
    if (phone.length < 10) return null
    return { phone, name: parsed.name ?? "" }
  } catch {
    return null
  }
}

export function saveCustomer(slug: string, customer: SavedCustomer) {
  const phone = onlyNumbers(customer.phone)
  if (phone.length < 10) return
  try {
    window.localStorage.setItem(
      key(slug),
      JSON.stringify({ phone, name: customer.name.trim() })
    )
  } catch {
    // Modo anônimo sem armazenamento: só não lembra o cliente.
  }
  window.dispatchEvent(new Event(EVENT))
}

export function forgetCustomer(slug: string) {
  try {
    window.localStorage.removeItem(key(slug))
    window.localStorage.removeItem(`${key(slug)}.statuses`)
  } catch {
    // ignora
  }
  window.dispatchEvent(new Event(EVENT))
}

/**
 * O atalho da Tela de Início do iPhone tem armazenamento separado do Safari.
 * Por isso, com o cliente identificado, o endereço da página (e o manifesto)
 * levam o celular dele em `?cliente=`: o iPhone salva o atalho com esse
 * endereço e, ao abrir por ele, o cliente já entra identificado.
 */
export function adoptCustomerFromUrl(slug: string) {
  if (typeof window === "undefined") return
  const phone = onlyNumbers(
    new URL(window.location.href).searchParams.get("cliente") ?? ""
  )
  if (phone.length >= 10 && !getSavedCustomer(slug)) {
    saveCustomer(slug, { phone, name: "" })
  }
}

/** Mantém o `?cliente=` do endereço igual ao cliente salvo (ou sem ele). */
export function syncCustomerToUrl(phone: string | null) {
  if (typeof window === "undefined") return
  const url = new URL(window.location.href)
  if ((url.searchParams.get("cliente") ?? null) === phone) return
  if (phone) url.searchParams.set("cliente", phone)
  else url.searchParams.delete("cliente")
  window.history.replaceState(window.history.state, "", url.toString())
}

/** Cliente salvo neste aparelho para o salão, atualizado em todas as telas. */
export function useSavedCustomer(slug: string) {
  const [customer, setCustomer] = React.useState(() => getSavedCustomer(slug))

  React.useEffect(() => {
    const update = () => setCustomer(getSavedCustomer(slug))
    update()
    window.addEventListener(EVENT, update)
    window.addEventListener("storage", update)
    return () => {
      window.removeEventListener(EVENT, update)
      window.removeEventListener("storage", update)
    }
  }, [slug])

  return customer
}

/** Primeiro nome, para o "Olá, Maria". */
export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? ""
}

/**
 * Dados completos do cliente salvo, buscados na API, prontos para o agendamento
 * pular a etapa "Seus dados". `null` quando não há cliente salvo (ou ele não
 * existe mais no salão).
 */
export function useRememberedCustomer(slug: string, packageId?: string) {
  const saved = useSavedCustomer(slug)

  const query = useQuery({
    queryKey: ["public", "remembered-customer", slug, saved?.phone, packageId],
    enabled: !!saved,
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      try {
        const verified = await customerVerify(saved!.phone, slug, packageId)
        if (!verified?.name) return null
        const data: CreateCustomerRequest = {
          name: verified.name,
          phoneNumber: maskPhone(verified.phoneNumber),
          birthDate: formatIsoToDateBr(verified.birthDate ?? ""),
          email: verified.email ?? "",
          cpf: verified.cpf ?? "",
          notes: verified.notes ?? "",
          state: verified.state ?? "",
          city: verified.city ?? "",
          address: verified.address ?? "",
        }
        return {
          data,
          hasPackageAvailable: verified.hasPackageAvailable,
        }
      } catch {
        return null
      }
    },
  })

  return {
    saved,
    customer: saved ? (query.data ?? null) : null,
    isLoading: !!saved && query.isLoading,
  }
}
