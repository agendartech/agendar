import { useMutation, useQueryClient } from "@tanstack/react-query"
import { BookUser, FileUp, Loader2, Users } from "lucide-react"
import React from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { importCustomers } from "@/http/customers/import-customers"
import {
  contactPickerSupported,
  type PhoneContact,
  parseVcf,
  pickPhoneContacts,
  uniqueByPhone,
} from "@/lib/contacts"
import { maskPhone } from "@/lib/masks"

/**
 * Importa os contatos do celular como clientes, todos de uma vez. No Android
 * a agenda abre direto; no iPhone (e em qualquer celular) dá para usar o
 * arquivo de contatos (.vcf). Quem já é cliente não é duplicado.
 */
export function ImportContacts() {
  const queryClient = useQueryClient()
  const fileRef = React.useRef<HTMLInputElement>(null)
  const [contacts, setContacts] = React.useState<PhoneContact[]>([])
  const canPick = contactPickerSupported()

  function addContacts(found: PhoneContact[]) {
    if (found.length === 0) {
      toast.error("Nenhum contato com celular válido encontrado.")
      return
    }
    setContacts(current => uniqueByPhone([...current, ...found]))
  }

  async function pickFromPhone() {
    try {
      addContacts(await pickPhoneContacts())
    } catch {
      toast.error("Não foi possível abrir os contatos do celular.")
    }
  }

  async function readFile(event: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    event.target.value = ""
    const texts = await Promise.all(files.map(file => file.text()))
    addContacts(texts.flatMap(parseVcf))
  }

  const { mutate, isPending } = useMutation({
    mutationFn: () => importCustomers(contacts),
    onSuccess: result => {
      queryClient.invalidateQueries({ queryKey: ["customers"] })
      setContacts([])
      const parts = [
        `${result.created} ${result.created === 1 ? "cliente novo" : "clientes novos"}`,
      ]
      if (result.skipped > 0) parts.push(`${result.skipped} já cadastrados`)
      toast.success(`Importação concluída: ${parts.join(", ")}.`)
    },
    onError: (error: any) => {
      toast.error(
        error?.response?.data?.message ?? "Falha ao importar os contatos."
      )
    },
  })

  return (
    <div className="max-w-xl space-y-4 lg:max-w-none">
      <p className="text-sm text-muted-foreground">
        Traga os contatos da agenda do celular para a lista de clientes, todos
        de uma vez. Quem já é cliente (mesmo celular) não é duplicado.
      </p>

      <div className="grid gap-2 sm:grid-cols-2">
        {canPick && (
          <Button variant="outline" onClick={pickFromPhone}>
            <BookUser className="size-4" /> Escolher da agenda
          </Button>
        )}
        <Button variant="outline" onClick={() => fileRef.current?.click()}>
          <FileUp className="size-4" /> Arquivo de contatos (.vcf)
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".vcf,text/vcard,text/x-vcard"
          multiple
          className="hidden"
          onChange={readFile}
        />
      </div>

      <details className="rounded-lg border p-3 text-sm text-muted-foreground">
        <summary className="cursor-pointer font-medium text-foreground">
          Como pegar o arquivo de contatos
        </summary>
        <ul className="mt-2 list-disc space-y-1.5 pl-5">
          <li>
            <b>iPhone:</b> abra o app Contatos, toque em "Listas" no canto
            superior esquerdo, segure "Todos os Contatos" e escolha "Exportar".
            Salve em Arquivos e escolha o arquivo aqui.
          </li>
          <li>
            <b>Android:</b> no app Contatos, abra o menu e toque em "Gerenciar
            contatos" → "Exportar" (ou "Importar/Exportar"). Depois escolha o
            arquivo .vcf aqui.
          </li>
          {canPick && (
            <li>
              Ou use "Escolher da agenda" e marque os contatos que quer trazer.
            </li>
          )}
        </ul>
      </details>

      {contacts.length > 0 && (
        <div className="space-y-3 rounded-xl border p-4">
          <p className="flex items-center gap-2 font-semibold">
            <Users className="size-4" />
            {contacts.length}{" "}
            {contacts.length === 1
              ? "contato encontrado"
              : "contatos encontrados"}
          </p>
          <ul className="max-h-60 divide-y overflow-y-auto rounded-md border text-sm">
            {contacts.slice(0, 200).map(contact => (
              <li
                key={contact.phoneNumber}
                className="flex justify-between gap-3 px-3 py-2"
              >
                <span className="truncate">{contact.name || "Sem nome"}</span>
                <span className="shrink-0 text-muted-foreground">
                  {maskPhone(contact.phoneNumber)}
                </span>
              </li>
            ))}
            {contacts.length > 200 && (
              <li className="px-3 py-2 text-muted-foreground">
                e mais {contacts.length - 200}…
              </li>
            )}
          </ul>
          <div className="flex gap-2">
            <Button
              className="flex-1"
              disabled={isPending}
              onClick={() => mutate()}
            >
              {isPending && <Loader2 className="size-4 animate-spin" />}
              Importar todos ({contacts.length})
            </Button>
            <Button
              variant="outline"
              disabled={isPending}
              onClick={() => setContacts([])}
            >
              Limpar
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
