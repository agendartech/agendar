# Customers (Clientes)

Gerenciamento de clientes do estabelecimento.

## Identificação

Cliente é identificado pela combinação **telefone + estabelecimento**:
```typescript
// Unique constraint
(phoneNumber, establishmentId)
```

Não existe cliente "global" - cada estabelecimento tem seu próprio cadastro.

## Campos do Cliente

```typescript
{
  id: uuid
  name: string
  phoneNumber: string  // Identificador principal
  email?: string
  cpf?: string
  birthDate?: date
  address?: string
  city?: string
  state?: string
  notes?: string       // Observações internas
  establishmentId: uuid
}
```

## Verificação por Telefone

```
GET /customers/verify?phone={phone}&slug={slug}&packageId={optional}
```

Retorna:
- `id`, nome e celular do cliente se existir. CPF, e-mail, endereço,
  nascimento e observações vêm sempre `null`: a rota não tem login
- `birthDayMonth`: dia e mês do nascimento ("DD/MM") ou `null`. O link mostra
  o campo já preenchido com o ano oculto; o ano nunca sai sem login
- `hasPackageAvailable`: boolean indicando se tem pacote ativo

### Critérios de Pacote Disponível:
- `paid: true`
- `remainingSessions > 0`
- `expiresAt > now` ou `expiresAt = null`

## Horários livres (`utils/free-slots.ts`)

- `GET /availability?date&employeeId&serviceId&establishmentId`: horários
  livres do dia
- `GET /availability/next-day` (sem `date`): primeiro dia com horário livre a
  partir de hoje, até 60 dias, ou `null`. O agendamento abre nesse dia

As duas são públicas e usam a mesma regra: expediente, pausa, bloqueios,
agendamentos não cancelados e hora que já passou.

## Autenticação

### Rotas do Partner (admin):
- Usam JWT (Partner Auth)
- CRUD completo de clientes

### Rotas Públicas (cliente):
- Sem JWT
- Verificação por telefone + slug
- Headers `x-customer-phone` + `x-establishment-id`

## Relacionamentos

Cliente pode ter:
- Múltiplos `appointments`
- Múltiplos `customerServicePackages`
- Múltiplos `customerLoyaltyPoints` (por programa)

## Exclusão (`archiveCustomer` em `utils/archive.ts`)

`DELETE /customers/:id` não apaga a linha: marca `deleted_at`, apaga os dados
pessoais (vira "Cliente excluído") e libera o celular para um cadastro novo,
que começa do zero. Cancela agendamentos em aberto, encerra assinatura, saldo
de pacote e pontos, e devolve ao estoque produto não pago. Atendimentos feitos
e pagamentos continuam nos relatórios. Consultas que listam ou buscam cliente
por id filtram `deleted_at IS NULL`.

## Importar contatos

`POST /customers/import` recebe `{ contacts: [{ name, phoneNumber }] }` (até
5000) e cria os clientes de uma vez. O celular é normalizado (só dígitos, tira
+55, aceita 10 ou 11 dígitos; número de outro país é descartado). Quem já é
cliente da loja com o mesmo celular é pulado (`ON CONFLICT DO NOTHING` na
unique `establishment_id + phone_number`). Responde `{ created, skipped,
invalid }`. A tela fica em Minha loja → aba Contatos (Contact Picker no
Android, arquivo .vcf em qualquer celular).
