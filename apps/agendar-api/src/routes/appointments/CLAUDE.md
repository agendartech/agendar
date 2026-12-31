# Appointments

Gerenciamento de agendamentos de serviços.

## Status do Agendamento

```typescript
type AppointmentStatus = "scheduled" | "completed" | "canceled"
```

**Regra de transição**: Uma vez "completed", não pode voltar para outro status.

## Tipos de Pagamento

```typescript
type PaymentType = "pix" | "credit_card" | "debit_card" | "cash" | "package" | "loyalty" | "other"
```

## Criação de Agendamento

### Validações obrigatórias:
1. **Funcionário presta o serviço** - Checa `employeeServices`
2. **Sem conflito de horário** - Verifica overlap com agendamentos não cancelados
3. **Sem bloqueio manual** - Verifica `employeeTimeBlocks`
4. **Sem bloqueio recorrente** - Verifica `employeeRecurringBlocks` por dia da semana

As checagens 2-4 ficam em `utils/appointment-conflicts.ts`
(`findScheduleConflict`) e valem para `POST /appointments` e
`POST /appointments/use-package`. Ambas rodam numa transação com
`lockEmployeeSchedule` (advisory lock por profissional), o que impede duas
reservas simultâneas no mesmo horário.

### Cálculo de horário:
```typescript
endTime = startTime + service.durationInMinutes
```

### Detecção de conflito (overlap):
```sql
startTime < :newEndTime AND endTime > :newStartTime
```

### Notificações (`utils/notify-new-appointment.ts`)
Após criar (avulso ou com pacote), fire-and-forget:
- Push FCM para o dono (token salvo com o id do partner) e para o profissional (id do employee)
- WhatsApp de confirmação para o cliente (Z-API)

O painel web avisa com som e notificação do navegador consultando
`GET /establishments/appointments/recent` (últimas 24h; employee vê só os próprios).

## Completar Agendamento

Ao marcar como "completed", o sistema (numa transação, com a linha do
agendamento travada via `FOR UPDATE`):

1. **Se usou pacote** (`customerServicePackageId`):
   - Registra uso em `customerServicePackageUsages`
   - Decrementa `remainingSessions` do pacote

   - Pacote ainda não pago: o valor cobrado é lançado em Pacotes e a sessão sai com valor 0

   Em todos os casos grava `commission_rate` (e `commission_base` na assinatura e no pacote).

2. **Processa fidelidade**:
   - Se `paymentType === "loyalty"`: **deduz** `requiredPoints` do programa
   - Se outro pagamento: **adiciona** pontos conforme `loyaltyPointRules`

Os efeitos acima só rodam na transição para "completed". Reenviar
"completed" para um agendamento já concluído só atualiza os dados de
pagamento.

## Agendamento com Pacote

### Fluxo de alocação:
1. Busca pacotes do cliente com `remainingSessions > 0`
2. Para cada pacote, conta agendamentos "scheduled" ou "completed"
3. Seleciona o primeiro pacote com slots disponíveis
4. Se nenhum disponível, **cria novo `customerServicePackage` automaticamente**

### Priorização:
- Pacotes mais antigos primeiro (`orderBy purchasedAt`)
- Respeita expiração (`expiresAt` se definido)

## Autenticação

- **Criação**: Customer Auth (headers `x-customer-phone` + `x-establishment-id`)
- **Atualização de status**: Partner Auth (JWT) + Subscription ativa

## Comanda (`POST /partner/appointments/close-tab`)

Fecha de uma vez vários agendamentos `scheduled` do mesmo cliente (no painel,
os do mesmo dia). Cada item passa por `completeOrUpdateAppointment` (a mesma
conclusão do check-out individual: pacote e fidelidade), tudo numa transação:
se um item falhar (já concluído, outro cliente, repetido), nada é gravado.

No painel, a comanda lista todos os serviços em aberto do dia, mas só cobra e
conclui os selecionados. Os marcados como prontos já vêm selecionados; o resto
vem desmarcado e continua `scheduled`.

### Pronto (`PATCH /partner/appointments/:id/done`)

`{ done: boolean }` grava ou limpa `service_done_at`: o profissional avisa que
o serviço foi feito. Não cobra, não conclui e não mexe em pacote ou fidelidade.
Só vale para `scheduled` e até o dia de hoje; employee só marca os próprios,
a não ser com "agenda" ou "caixa".

### Cancelar (`PATCH /partner/appointments/:id/cancel`)

`reason` é obrigatório. Employee precisa da permissão "excluir_servicos"
(desligada por padrão). Grava `canceled_at`, `canceled_by` (nome de quem
cancelou; "Cliente, pelo link" na rota pública) e `cancel_reason`. O "Excluir"
da comanda usa esta rota: o registro não é apagado. Só o dono recebe esses
dados em `GET /establishments/appointments` (`cancellation`). A rota
`/status` não aceita "canceled".

Produtos vendidos no salão entram na mesma comanda (`products:
[{productId, quantity}]`, pagos com `productPaymentType`). A baixa de estoque
é um `UPDATE ... WHERE stock >= quantity`: sem estoque, a comanda inteira volta
com 400. Cada venda vira uma linha em `product_sales`. Profissionais também
podem fechar comanda (só com os próprios agendamentos).
