# Customer messages (WhatsApp ao cliente)

Mensagens automáticas ao cliente final pela Z-API. O dono liga, desliga e
edita cada uma em Minha loja > Mensagens.

## Endpoints

| Rota | Quem | O que faz |
|---|---|---|
| `GET /customer-messages` | dono | As 4 mensagens da loja, os campos aceitos, o final fixo e a situação do envio (`on`, `off` sem chaves, `disconnected`) |
| `PUT /customer-messages/:kind` | dono | Liga, desliga ou troca o texto (até 1000 caracteres; campo desconhecido é recusado) |
| `GET` e `PUT /public/:slug/whatsapp-preferences` | cliente | Escolhe o que recebe, pelo link assinado da mensagem (`c` = cliente, `k` = assinatura) |

## Mensagens (`utils/customer-messages.ts`)

| Tipo | Padrão | Quando sai |
|---|---|---|
| `confirmation` | ligada | Agendamento novo (`notify-new-appointment.ts`) |
| `reminder` | ligada | 1 hora antes (`jobs/appointment-reminders.ts`) |
| `cancellation` | ligada | A loja cancela um horário futuro, ou exclui o profissional ou o serviço. Não sai quando o próprio cliente cancela nem para horário que já passou. O motivo não vai na mensagem |
| `birthday` | desligada | `jobs/birthday-messages.ts`: das 9h às 20h, 5 por minuto, uma vez por ano, só loja com plano em dia |

## Regras

- Um número só, o do Agendar (`ZAPI_*`), envia por todas as lojas. Por isso o
  final fixo diz o nome e o telefone da loja; o dono não consegue tirá-lo.
- `customer_messages` só guarda o que o dono mudou. `body` nulo é o padrão.
- `customers.whatsapp_opt_out`: `birthday` (só fica sem o aniversário) ou `all`
  (nenhuma, inclusive o aviso de vencimento da assinatura). O dono também muda
  no cadastro do cliente.
- `ZAPI_API_URL` só muda em teste, para apontar para uma Z-API simulada.
