# Clube de assinatura

O cliente final paga uma mensalidade fixa ao salão e tem os serviços
cobertos. Não confundir com `routes/subscription`, que é o plano do salão no
Agendar.

## Endpoints

| Rota | Quem | O que faz |
|---|---|---|
| `GET /club` | dono | `enabled` + planos (com assinantes ativos) |
| `PATCH /club` | dono | Liga/desliga o clube (`establishments.club_enabled`) |
| `POST /club/plans`, `PUT /club/plans/:id` | dono | Planos: nome, preço (centavos), limite mensal (`null` = ilimitado), `serviceIds` (vazio = todos), ativo |
| `GET /club/members` | dono | Assinantes com plano, status e `paidUntil` |
| `POST /club/members` | dono | Adiciona assinante (fica `pending`) |
| `POST /club/members/:id/payments` | dono | Registra mensalidade: ativa e empurra `paidUntil` um mês |
| `POST /club/members/:id/cancel` | dono | Cancela |
| `GET /club/coverage?customerId&date` | dono e profissional | Assinatura cobrindo o dia, uso e limite (comanda) |
| `GET /public/:slug/club` | público | Planos ativos (vazio com o clube desligado) |
| `GET /public/:slug/club/me?phone` | público | Assinatura do cliente pelo celular |
| `POST /public/:slug/club/subscribe` | público | Assina pelo link (acha ou cadastra o cliente), fica `pending` |
| `POST /public/:slug/club/cancel` | público | O cliente desiste pelo link; só cancela assinatura `pending` |

## Regras de Negócio

- Só vale com o clube ativado pelo dono (em Minha loja ou na tela do clube;
  padrão desligado). Desligado, o link não mostra planos
  e a comanda não oferece assinatura.
- Pagamento no salão ou online, conforme a loja aceita (Minha loja >
  Pagamentos; ver `routes/online-payments`). `subscribe` pelo link recusa
  quando a loja só aceita online. No salão: assinatura escolhida e ainda
  não paga (`pending`): o cliente agenda pela lista normal; a comanda do
  primeiro serviço do plano cobra a 1ª mensalidade uma vez (o serviço sai
  como `subscription` R$ 0) e, ao fechar, `close-tab` chama
  `registerClubPayment` com a forma de pagamento da comanda: ativa a
  assinatura e lança em `club_payments`. `GET /club/coverage` devolve
  `pending` para a comanda. O dono também pode registrar no painel antes.
  Se a assinatura ainda está em dia, o novo mês começa no dia seguinte ao
  `paidUntil`; vencida, começa na data do pagamento.
- Atendimento coberto é concluído com `paymentType = "subscription"` e valor
  0 (a receita é a mensalidade, em `club_payments`). A conclusão valida
  assinatura ativa no dia do agendamento e o limite do mês
  (`coverage.ts`), contando atendimentos concluídos como `subscription`.
- Serviços do plano ficam em `club_plan_services`; sem linhas, o plano cobre
  todos os serviços. A conclusão recusa `subscription` em serviço fora do
  plano, e a cobertura devolve `serviceIds` (`null` = todos) para a comanda.
- Atendimento concluído pela assinatura (ou pelo pacote) não soma pontos na
  fidelidade; o mesmo serviço pago à parte continua somando.
- Ao agendar pelo link, assinatura que cobre o serviço vem antes do pacote:
  só sem ela o agendamento é preso a um pacote pago do cliente
  (`utils/package-coverage.ts`).
- `GET /public/:slug/club/me` devolve também `monthlyLimit`,
  `usedThisMonth` (mês atual, horário de Brasília), `serviceIds` e
  `covered`: o link usa para mostrar "Faltam X dias", atendimentos restantes
  e "Incluso na sua assinatura" nos serviços.
- `autoRenew`: mensalidade automática no cartão. Vencida, ainda cobre por 3
  dias (`AUTO_RENEW_GRACE_DAYS`), tempo de o Mercado Pago cobrar. O clube não
  pode ser desligado com assinante assim, e cancelar pelo painel para a
  cobrança e devolve a parte não usada do que foi pago online.
- `club_payments.online`: entrou (ou saiu, valor negativo na devolução) pela
  conta do Mercado Pago da loja.
- Um cliente tem no máximo uma assinatura pendente ou ativa por vez.
