import qrcode from "qrcode-generator"

const WIDTH = 1200
const HEIGHT = 1500
const QR_SIZE = 900
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"

/**
 * Imagem pronta para imprimir: nome da loja, QR Code e link.
 * Síncrona de propósito: o iPhone só deixa compartilhar se o arquivo ficar
 * pronto na hora do toque.
 */
export function createStoreQrCode(store: {
  name: string
  slug: string
  url: string
}) {
  const canvas = document.createElement("canvas")
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas indisponível")

  ctx.fillStyle = "#ffffff"
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  ctx.fillStyle = "#000000"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"

  // Diminui a letra até caber na largura; o maxWidth cobre o que sobrar.
  const write = (text: string, y: number, size: number, weight: number) => {
    const maxWidth = WIDTH - 160
    let fontSize = size
    do {
      ctx.font = `${weight} ${fontSize}px ${FONT}`
      fontSize -= 2
    } while (fontSize > 28 && ctx.measureText(text).width > maxWidth)
    ctx.fillText(text, WIDTH / 2, y, maxWidth)
  }

  write(store.name, 130, 84, 700)
  write("Aponte a câmera do celular e agende", 235, 44, 400)

  const qr = qrcode(0, "M")
  qr.addData(store.url)
  qr.make()
  const count = qr.getModuleCount()
  // Módulo em pixels inteiros, para as bordas saírem nítidas na impressão.
  const cell = Math.floor(QR_SIZE / count)
  const left = Math.round((WIDTH - cell * count) / 2)
  const top = 330 + Math.round((QR_SIZE - cell * count) / 2)
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) {
        ctx.fillRect(left + col * cell, top + row * cell, cell, cell)
      }
    }
  }

  write(store.url.replace(/^https?:\/\//, ""), 1370, 48, 600)

  const base64 = canvas.toDataURL("image/png").split(",")[1]
  const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0))
  return new File([bytes], `qr-code-${store.slug}.png`, { type: "image/png" })
}
