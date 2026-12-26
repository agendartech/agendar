# Dashboard (Analytics)

Métricas e relatórios para o estabelecimento.

## Padrão de Consulta

Todas as métricas:
- Filtram por `establishmentId` (do token)
- Filtram por período (`startDate`, `endDate` no formato "YYYY-MM-DD")
- Consideram apenas agendamentos com `status = "completed"`

## Métricas Disponíveis

### Financeiras:
- **Revenue**: Receita total (`SUM(paymentAmount)`)
- **Daily Revenue**: Receita por dia
- **Net Revenue**: Receita - Comissões
- **Average Ticket**: Ticket médio só dos atendimentos pagos (`paymentAmount > 0`): assinatura, sessão de pacote e brinde ficam de fora

### Por Funcionário:
- **Employee Revenue**: Faturamento por profissional
- **Employee Commission**: Comissão por profissional
- **Employee Services** (`GET /establishments/employee-services?employeeId=`):
  atendimentos concluídos de um profissional, um por linha, com valor, comissão
  e totais. Os totais têm de bater com os dois gráficos acima

### Por Serviço:
- **Most Booked Services**: Serviços mais agendados
- **Top Services**: Serviços que mais faturam
- **Services by Employee**: Serviços por funcionário
- **Monthly Services**: Serviços por mês

### Pagamentos:
- **Top Payment Methods**: Distribuição por forma de pagamento

## Cálculo de Comissão

`utils/commission-sql.ts`, usado em toda consulta de comissão:

```sql
COALESCE(commission_base, payment_amount) * commission_rate
```

`commission_rate` é gravado na conclusão, então mudar o percentual do
profissional não altera o que já foi feito. Assinatura usa o preço do serviço
como base. Sessão de pacote usa valor pago ÷ sessões, com o percentual do
pacote (`packages.commission`).

Profissional excluído (`employees.deleted_at`) só aparece nos gráficos do
período em que atendeu.

## Retorno em Centavos

Valores monetários retornados em centavos (multiplicados por 100):
```typescript
revenueInCents: Math.round(parseFloat(totalCommission) * 100)
```

## Vendas de produtos (`GET /establishments/product-sales`)

Faturamento, custo, lucro e unidades das vendas de produtos lançadas na
comanda (`product_sales`), filtradas por `sale_date` (o dia da comanda, como
`appointments.date`). Também devolve os 10 mais vendidos (agrupados pelo nome
gravado na venda) e os produtos ativos com estoque até 3. Fica fora da receita
dos serviços e das comissões. Só o dono acessa.

## Produtos e assinaturas no financeiro

- `daily-revenue` soma serviços concluídos, produtos pagos
  (`product_sales.paid`, pelo `sale_date`) e mensalidades do clube
  (`club_payments.paid_at`); cada dia traz `value` (total), `services`,
  `products` e `subscriptions` em centavos. O card "Receita Total" soma os
  dias.
- `net-revenue` = receita total − custos (comissões, folha, despesas fixas e
  variáveis e custo dos produtos vendidos). É o mesmo lucro de
  `GET /expenses` (`getExpensesReport`), para os dois baterem.
- Para o profissional com acesso aos relatórios, `net-revenue` desconta só
  comissões e custo dos produtos e devolve `includesExpenses: false`: com a
  folha no valor, ele descobriria os salários.
