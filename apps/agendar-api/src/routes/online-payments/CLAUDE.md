# Pagamento online (Mercado Pago)

O cliente final paga pacote e assinatura pelo link, com Pix ou cartão. O
dinheiro cai na conta do Mercado Pago **da loja**; o Agendar não cobra
comissão. Serviço avulso continua sendo pago na loja. Não confundir com
`routes/subscription`, que é o plano do salão no Agendar (Stripe).

Sem `MERCADO_PAGO_CLIENT_ID` e `MERCADO_PAGO_CLIENT_SECRET` tudo fica
desligado e as lojas seguem só com pagamento no salão.

## Endpoints

| Rota | Quem | O que faz |
|---|---|---|
| `GET /online-payments` | dono | Formas aceitas e conta conectada |
| `PATCH /online-payments/settings` | dono | Liga online, na loja ou os dois (nunca nenhum) |
| `POST /online-payments/connect` | dono | Endereço de autorização no Mercado Pago |
| `POST /online-payments/connect/finish` | dono | Troca o `code` pelo acesso à conta e liga o online |
| `DELETE /online-payments/connect` | dono | Para as mensalidades automáticas e desconecta |
| `GET /online-payments/history` | dono | Pagamentos do período (`startDate`, `endDate`, dia de São Paulo), taxa e devoluções; `openRefunds` traz as pendentes de qualquer período |
| `POST /online-payments/:id/refund` e `/refund/retry` | dono | Devolve valor escolhido / tenta de novo |
| `POST /public/:slug/online-payments` | público | Abre o pagamento (`package`, `club`, `club-auto`) |
| `GET /public/:slug/online-payments/:id?key` | público | Situação da compra |
| `POST /public/:slug/online-payments/:id/cancel` | público | `all` cancela e devolve; `renewal` só para de renovar |
| `POST /webhook/mercado-pago` | Mercado Pago | Aviso de que algo mudou |

## Fluxos

- **Conectar**: OAuth volta em `FRONTEND_URL/app/mercado-pago`. O `state` é
  assinado e preso à loja. Os tokens ficam cifrados (`utils/secret-box.ts`,
  chave derivada do `JWT_SECRET`) e são renovados sozinhos. Se o Mercado Pago
  recusar, `needs_reconnect` tira o online do link e o dono é avisado.
- **Pagar**: `online_payments` guarda o pedido; `applyPayment`
  (`utils/online-payments.ts`) confere conta, moeda e valor, ativa o pacote ou
  a assinatura e lança em `club_payments`, tudo com a linha travada: avisos
  repetidos não ativam duas vezes. Pagamento que não pode ser usado (em dobro,
  valor errado, já pago na loja) volta inteiro.
- **Ainda não aprovado**: `attempt` guarda a última tentativa (`waiting` Pix
  gerado, `review` em análise, `refused` recusado). Null: voltou sem pagar. O
  link do cliente mostra uma mensagem para cada caso.
- **Mensalidade automática**: `online_subscriptions` espelha a assinatura do
  Mercado Pago; cada cobrança vira uma linha em `online_payments`.
- **Pix ou um mês só**: `jobs/online-payments.ts` avisa 3 dias antes e no dia
  do vencimento, com o link para pagar.
- **Aviso perdido**: o mesmo job confere pedidos abertos, cobranças e
  devoluções pendentes.

## Regras de Negócio

- A fatura do cartão mostra o nome da loja (`statement_descriptor`, até 13
  caracteres). O Mercado Pago não aceita isso na mensalidade automática: ali,
  e na página de pagamento, vale o nome da conta conectada.
- O aviso do Mercado Pago **nunca** é tratado como prova: ele só diz qual id
  reler com o token da loja. Por isso não há segredo de webhook.
- O cliente não tem login: a compra é gerida com `key` (HMAC do id), que vai
  na resposta e no link de volta. Trocar o `JWT_SECRET` invalida essas chaves
  e as contas conectadas.
- Devolução (`utils/refund-rules.ts`): até 7 dias e sem uso, tudo. Depois:
  no pacote, a proporção de sessões não usadas; na assinatura, os dias que
  faltam, limitado ao que foi pago menos o preço normal dos serviços usados.
- Sem saldo na conta da loja, a devolução fica pendente, o dono é avisado e o
  job tenta a cada 6 horas. Passados 180 dias do pagamento, o Mercado Pago não
  devolve: a loja acerta direto com o cliente.
- Pagamento online fica fora da gaveta do caixa e aparece à parte no resumo do
  dia (`byMethod.online`); entra no faturamento pelo valor cheio.
