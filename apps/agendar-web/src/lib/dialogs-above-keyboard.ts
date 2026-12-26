/** Menos que isto é a barra do navegador que apareceu, não o teclado. */
const MIN_KEYBOARD_HEIGHT = 120

const TYPING =
  "textarea, select, [contenteditable=true], input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=file])"

/**
 * No celular, o teclado cobre a metade de baixo da tela e as janelas ficam no
 * meio dela. Com ele aberto, `data-keyboard` no `<html>` leva a janela para o
 * topo da parte visível (regra em `index.css`).
 *
 * O iPhone só encolhe o `visualViewport`; o aplicativo Android encolhe a
 * página inteira. Por isso a altura é comparada com a maior já vista.
 */
export function keepDialogsAboveKeyboard() {
  const viewport = window.visualViewport
  if (!viewport) return

  const root = document.documentElement
  let width = window.innerWidth
  let fullHeight = window.innerHeight

  function update() {
    if (!viewport) return

    if (window.innerWidth !== width) {
      width = window.innerWidth
      fullHeight = 0
    }
    fullHeight = Math.max(fullHeight, window.innerHeight)

    const hidden = fullHeight - viewport.height * viewport.scale
    const wasOpen = root.hasAttribute("data-keyboard")
    // O foco só conta para abrir: ao tocar em um botão ele sai do campo, e a
    // janela não pode se mexer antes de o toque terminar.
    const isOpen =
      hidden > MIN_KEYBOARD_HEIGHT &&
      window.matchMedia("(pointer: coarse)").matches &&
      (wasOpen || !!document.activeElement?.matches(TYPING))

    if (!isOpen) {
      root.removeAttribute("data-keyboard")
      return
    }

    root.style.setProperty("--visible-top", `${viewport.offsetTop}px`)
    root.style.setProperty("--visible-height", `${viewport.height}px`)
    root.setAttribute("data-keyboard", "")
    if (!wasOpen) showFocusedField()
  }

  viewport.addEventListener("resize", update)
  viewport.addEventListener("scroll", update)
  document.addEventListener("focusin", update)
}

/** Em janela alta, rola o conteúdo dela até o campo que está sendo escrito. */
function showFocusedField() {
  const field = document.activeElement
  const dialog = field?.closest(
    "[data-slot=dialog-content], [data-slot=alert-dialog-content]"
  )
  if (!field || !dialog) return

  const fieldBox = field.getBoundingClientRect()
  const dialogBox = dialog.getBoundingClientRect()
  if (fieldBox.top >= dialogBox.top && fieldBox.bottom <= dialogBox.bottom) {
    return
  }
  dialog.scrollTop +=
    fieldBox.top + fieldBox.height / 2 - (dialogBox.top + dialogBox.height / 2)
}
