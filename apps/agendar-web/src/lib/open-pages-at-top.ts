import type { RegisteredRouter } from "@tanstack/react-router"

/**
 * Abre cada página no topo: sem isso, a tela nova herda a rolagem da
 * anterior. Ao voltar, a tela fica onde estava. Mudar só a busca do endereço
 * (abas, filtros) não mexe na rolagem.
 */
export function openPagesAtTop(router: RegisteredRouter) {
  // Rolagem de cada página do histórico, no momento em que se saiu dela.
  const positions = new Map<number, number>()
  let index = router.history.location.state.__TSR_index
  let top = 0

  router.history.subscribe(({ location, action }) => {
    const next = location.state.__TSR_index
    if (action.type === "PUSH") positions.set(index, window.scrollY)
    const back = action.type !== "PUSH" && action.type !== "REPLACE"
    top = back ? (positions.get(next) ?? 0) : 0
    index = next
  })
  router.subscribe("onBeforeRouteMount", event => {
    if (event.fromLocation && event.pathChanged && !event.toLocation.hash) {
      window.scrollTo(0, top)
    }
  })
}
