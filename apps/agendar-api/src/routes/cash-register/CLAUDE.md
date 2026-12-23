# Caixa

Comandas do dia e abertura/fechamento do caixa (turno), como no PedeAí.
Valores sempre em centavos.

## Endpoints

| Rota | O que faz |
|---|---|
| `GET /cash-register` | Operador atual, caixa aberto (com o esperado até agora) e os 30 últimos fechamentos |
| `POST /cash-register/open` | Abre com o fundo de troco (`openingCents`); só um aberto por salão |
| `POST /cash-register/close` | Fecha com a contagem: `cash` obrigatório (gaveta com o fundo), Pix e cartões opcionais; grava esperado, contado e observação |
| `GET /cash-register/day?date` | Comandas do dia agrupadas por cliente (atendimentos, produtos, mensalidades) e o resumo: a receber, recebido e por forma |

## Regras de Negócio

- Esperado = fundo de troco em dinheiro + o que entrou entre a abertura e o
  fechamento, por forma: atendimentos por `appointments.completed_at`,
  produtos por `product_sales.paid_at` e mensalidades do clube por
  `club_payments.created_at`.
- Pacote, fidelidade e assinatura não passam pelo caixa (só `cash`, `pix`,
  `debit_card`, `credit_card` e `other`; "outro" não é conferido).
- Diferença = contado − esperado (positivo sobrou, negativo faltou).
- O nome de quem abriu/fechou é gravado como texto (dono ou profissional).
- Pagamento online (`club_payments.online`) não entra na gaveta: aparece em
  `byMethod.online`, e a devolução sai como valor negativo.
