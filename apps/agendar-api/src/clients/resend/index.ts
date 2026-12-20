import { Resend } from "resend"
import { env } from "@/env"

export const resend = new Resend(
  // Sem chave, o Resend nao e chamado (ver sendEmail).
  env.RESEND_API_KEY ?? "re_ausente"
)

/** Texto do email sem HTML, para o log quando o envio esta desligado. */
function htmlToText(html: string) {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

export async function sendEmail(to: string[], subject: string, body: string) {
  // Sem RESEND_API_KEY (ex.: ambiente de teste no Render), o email nao sai:
  // o conteudo vai para o log da API para que cadastro e recuperacao de
  // senha continuem funcionando (o codigo aparece la).
  if (!env.RESEND_API_KEY) {
    console.warn(
      `[email desligado] para ${to.join(", ")} | ${subject} | ${htmlToText(body)}`
    )
    return { data: null, error: null }
  }

  const { data, error } = await resend.emails.send({
    from: env.RESEND_EMAIL,
    to:
      env.RESEND_EMAIL === "Acme <onboarding@resend.dev>"
        ? ["delivered@resend.dev"]
        : to,
    subject,
    html: body,
  })

  return { data, error }
}
