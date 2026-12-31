import React from "react"

/**
 * Compras online feitas neste aparelho. A chave prova que foi este cliente
 * quem comprou: só com ela dá para cancelar e pedir a devolução. Ela também
 * vai no link de confirmação, que abre em qualquer aparelho.
 */
export interface PurchaseRef {
  id: string
  key: string
}

const EVENT = "agendar:online-purchases"
const storageKey = (slug: string) => `agendar.online-purchases.${slug}`
const MAX_REFS = 12

export function getPurchaseRefs(slug: string): PurchaseRef[] {
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(storageKey(slug)) ?? "[]"
    )
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function write(slug: string, refs: PurchaseRef[]) {
  try {
    window.localStorage.setItem(storageKey(slug), JSON.stringify(refs))
  } catch {
    // Sem armazenamento: o link de confirmação continua funcionando.
  }
  window.dispatchEvent(new Event(EVENT))
}

export function savePurchaseRef(slug: string, ref: PurchaseRef) {
  const others = getPurchaseRefs(slug).filter(item => item.id !== ref.id)
  write(slug, [ref, ...others].slice(0, MAX_REFS))
}

export function forgetPurchaseRef(slug: string, id: string) {
  write(
    slug,
    getPurchaseRefs(slug).filter(item => item.id !== id)
  )
}

/** Volta do Mercado Pago ou link de confirmação: `?pagamento=&chave=`. */
export function readPurchaseFromUrl(): PurchaseRef | null {
  const params = new URL(window.location.href).searchParams
  const id = params.get("pagamento")
  const key = params.get("chave")
  return id && key ? { id, key } : null
}

/** O Mercado Pago disse na volta que o pagamento foi aprovado. */
export function returnedApproved() {
  const params = new URL(window.location.href).searchParams
  return params.get("collection_status") === "approved"
}

/** Tira a chave (e o que o Mercado Pago acrescenta) do endereço. */
export function clearPurchaseFromUrl() {
  const url = new URL(window.location.href)
  const customer = url.searchParams.get("cliente")
  url.search = customer ? `?cliente=${customer}` : ""
  window.history.replaceState(window.history.state, "", url.toString())
}

export function usePurchaseRefs(slug: string) {
  const [refs, setRefs] = React.useState(() => getPurchaseRefs(slug))
  React.useEffect(() => {
    const update = () => setRefs(getPurchaseRefs(slug))
    update()
    window.addEventListener(EVENT, update)
    window.addEventListener("storage", update)
    return () => {
      window.removeEventListener(EVENT, update)
      window.removeEventListener("storage", update)
    }
  }, [slug])
  return refs
}
