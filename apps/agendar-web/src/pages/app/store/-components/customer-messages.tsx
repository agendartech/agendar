import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AlarmClock,
  CalendarCheck,
  CalendarX,
  Gift,
  Loader2,
  type LucideIcon,
  Pencil,
  TriangleAlert,
} from "lucide-react"
import React from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import {
  type CustomerMessage,
  type CustomerMessageKind,
  type CustomerMessages as CustomerMessagesData,
  getCustomerMessages,
  updateCustomerMessage,
} from "@/http/customer-messages/customer-messages"
import { getErrorMessage } from "@/lib/error-message"

const KEY = ["customer-messages"]
const MAX_LENGTH = 1000

const KINDS: Record<
  CustomerMessageKind,
  { icon: LucideIcon; title: string; description: string }
> = {
  confirmation: {
    icon: CalendarCheck,
    title: "Depois de agendar",
    description: "Sai na hora em que o horário é marcado.",
  },
  reminder: {
    icon: AlarmClock,
    title: "1 hora antes",
    description:
      "Lembrete do atendimento. Não sai para quem marcou com menos de 1h10 de antecedência.",
  },
  cancellation: {
    icon: CalendarX,
    title: "Horário cancelado",
    description:
      "Sai quando você ou sua equipe cancela um horário que ainda não passou. O motivo não aparece para o cliente.",
  },
  birthday: {
    icon: Gift,
    title: "Aniversário",
    description:
      "Sai no dia, entre 9h e 20h, para clientes com data de nascimento no cadastro.",
  },
}

const FIELDS: Record<string, { label: string; example: string }> = {
  cliente: { label: "Nome do cliente", example: "Maria" },
  servico: { label: "Serviço", example: "Corte feminino" },
  profissional: { label: "Profissional", example: "Ana" },
  data: { label: "Data", example: "20/01/2027" },
  hora: { label: "Hora", example: "14:00" },
  loja: { label: "Nome do negócio", example: "" },
  link: { label: "Link do negócio", example: "" },
}

/** Mensagens que o cliente recebe no WhatsApp: ligar, desligar e editar. */
export function CustomerMessages({
  shop,
}: {
  shop: { name: string; slug: string }
}) {
  const { data, isLoading } = useQuery({
    queryKey: KEY,
    queryFn: getCustomerMessages,
  })

  if (isLoading || !data) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="size-6 animate-spin" />
      </div>
    )
  }

  const examples: Record<string, string> = {
    ...Object.fromEntries(
      Object.entries(FIELDS).map(([name, field]) => [name, field.example])
    ),
    loja: shop.name,
    link: `${window.location.origin}/${shop.slug}`,
  }

  return (
    <div className="max-w-lg space-y-4">
      <p className="text-sm text-muted-foreground">
        Mensagens automáticas para o WhatsApp do cliente, sem custo para você.
        Elas saem do número do Agendar, e o final de cada uma mostra o nome e o
        telefone do seu negócio.
      </p>
      {data.status !== "on" && (
        <p className="flex gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
          {data.status === "off"
            ? "O envio pelo WhatsApp ainda não foi ligado no Agendar. Você já pode deixar as mensagens prontas."
            : "O WhatsApp do Agendar está desconectado no momento, e as mensagens não estão saindo."}
        </p>
      )}
      {data.messages.map(message => (
        <MessageCard key={message.kind} message={message} examples={examples} />
      ))}
    </div>
  )
}

function MessageCard({
  message,
  examples,
}: {
  message: CustomerMessage
  examples: Record<string, string>
}) {
  const { icon: Icon, title, description } = KINDS[message.kind]
  const queryClient = useQueryClient()
  const textareaRef = React.useRef<HTMLTextAreaElement>(null)
  // Null = não está editando.
  const [draft, setDraft] = React.useState<string | null>(null)

  const save = useMutation({
    mutationFn: updateCustomerMessage,
    onSuccess: (_, saved) => {
      queryClient.setQueryData<CustomerMessagesData>(
        KEY,
        current =>
          current && {
            ...current,
            messages: current.messages.map(item =>
              item.kind === saved.kind ? { ...item, ...saved } : item
            ),
          }
      )
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  function toggle(enabled: boolean) {
    save.mutate(
      { kind: message.kind, enabled, body: message.body },
      {
        onSuccess: () =>
          toast.success(enabled ? "Mensagem ligada" : "Mensagem desligada"),
      }
    )
  }

  function saveDraft(body: string) {
    save.mutate(
      { kind: message.kind, enabled: message.enabled, body: body.trim() },
      {
        onSuccess: () => {
          setDraft(null)
          toast.success("Mensagem salva")
        },
      }
    )
  }

  function insertField(name: string) {
    const input = textareaRef.current
    if (draft === null || !input) return
    const token = `{${name}}`
    const { selectionStart: start, selectionEnd: end } = input
    setDraft(draft.slice(0, start) + token + draft.slice(end))
    // Depois do novo texto entrar, o cursor fica logo após o campo.
    requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(start + token.length, start + token.length)
    })
  }

  return (
    <section className="space-y-3 rounded-md border p-3">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 gap-3">
          <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
          <div className="space-y-1">
            <h2 className="font-medium">{title}</h2>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
        </div>
        <Switch
          checked={message.enabled}
          disabled={save.isPending}
          onCheckedChange={toggle}
          aria-label={title}
        />
      </div>

      {draft !== null && (
        <div className="space-y-2">
          <Textarea
            ref={textareaRef}
            value={draft}
            maxLength={MAX_LENGTH}
            aria-label={`Texto da mensagem: ${title}`}
            onChange={event => setDraft(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Toque para colocar no texto. Cada cliente recebe com os próprios
            dados. Para negrito, use *asteriscos*.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {message.fields.map(name => (
              <Button
                key={name}
                type="button"
                size="sm"
                variant="secondary"
                className="h-7 px-2 text-xs"
                onClick={() => insertField(name)}
              >
                + {FIELDS[name]?.label ?? name}
              </Button>
            ))}
          </div>
        </div>
      )}

      <Preview
        text={fillExample(draft ?? message.body, examples)}
        footer={message.footer}
      />

      {draft === null ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setDraft(message.body)}
        >
          <Pencil className="size-4" />
          Editar texto
        </Button>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={save.isPending || !draft.trim()}
            onClick={() => saveDraft(draft)}
          >
            {save.isPending && <Loader2 className="size-4 animate-spin" />}
            Salvar
          </Button>
          <Button size="sm" variant="outline" onClick={() => setDraft(null)}>
            Cancelar
          </Button>
          {draft !== message.defaultBody && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDraft(message.defaultBody)}
            >
              Usar texto padrão
            </Button>
          )}
        </div>
      )}
    </section>
  )
}

function fillExample(text: string, examples: Record<string, string>) {
  return text.replace(/\{(\w+)\}/g, (token, name) => examples[name] ?? token)
}

/** Balão como o cliente vê no WhatsApp. */
function Preview({ text, footer }: { text: string; footer: string }) {
  return (
    <div className="rounded-md bg-[#efeae2] p-3 dark:bg-[#0b141a]">
      <div className="w-fit max-w-full whitespace-pre-wrap break-words rounded-lg rounded-tl-none bg-white px-3 py-2 text-sm text-neutral-900 shadow-sm dark:bg-[#202c33] dark:text-neutral-100">
        {formatWhatsApp(text)}
        <span className="mt-3 block text-neutral-500 dark:text-neutral-400">
          {formatWhatsApp(footer)}
        </span>
      </div>
    </div>
  )
}

/** *negrito* e _itálico_, como no WhatsApp. */
function formatWhatsApp(text: string) {
  return text
    .split(/(\*[^*\n]+\*|(?<!\S)_[^\n]+_(?!\S))/g)
    .map((part, index) => {
      const inner = part.slice(1, -1)
      if (/^\*.+\*$/.test(part)) {
        return <strong key={index}>{inner}</strong>
      }
      if (/^_.+_$/.test(part)) {
        return <em key={index}>{inner}</em>
      }
      return part
    })
}
