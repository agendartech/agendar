# Despesas

Despesas do salão e lucro depois delas. Só o dono acessa: nenhuma rota está
nas áreas do profissional, porque a resposta traz salários.

## Endpoints

| Rota | O que faz |
|---|---|
| `GET /expenses?startDate&endDate` | Fixas, variáveis, comissões, folha, totais e lucro do período, em centavos |
| `POST /expenses` | Lança `fixed` (todo mês, a partir do mês de `date`) ou `variable` (só no dia `date`) |
| `PUT /expenses/:id` | Edita. Na fixa, `date` diz o mês e `scope` diz se o valor vale só nele (`month`) ou dele em diante (`onward`) |
| `DELETE /expenses/:id?from` | Apaga. Com `from`, a fixa para nesse mês e mantém os anteriores |

## Regras de Negócio

- Meses são guardados como o dia 1 (`utils/months.ts`).
- `expense_amounts` guarda o valor a partir de cada mês; mudar uma fixa não
  altera os meses anteriores.
- Comissões e folha são calculadas, nunca lançadas. A folha vem de
  `employee_salaries` (`utils/payroll.ts`): desativar ou excluir o
  profissional tira o mês atual em diante e mantém os anteriores.
- Fixas e folha entram na proporção dos dias quando o período não cobre o mês
  inteiro. Variáveis entram pelo dia.
- `revenueBySource` separa a receita em serviços, produtos, assinaturas e
  pacotes; as partes somam `revenue`.
- Lucro = `netRevenue` de `utils/revenue-totals.ts` (que já desconta comissões
  e custo dos produtos vendidos) − fixas − variáveis − folha. É o valor do
  cartão Receita Líquida do dono (`GET /establishments/net-revenue`).
