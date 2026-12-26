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
- `hasPackageAvailable`: boolean indicando se tem pacote ativo

### Critérios de Pacote Disponível:
- `paid: true`
- `remainingSessions > 0`
- `expiresAt > now` ou `expiresAt = null`

## Horários livres em tempo real

`GET /availability/stream?employeeId=&establishmentId=` (público, SSE) manda
`data: changed` quando a lista de `GET /availability` pode ter mudado; não leva
dado nenhum. A origem são gatilhos no Postgres (migration 0032) em
`appointments`, bloqueios e horário de funcionamento, escutados por
`utils/schedule-events.ts`. Rota nova que mexa na agenda não precisa avisar.
Limite de 2.000 telas por instância; acima disso a web fica só com a busca a
cada 30 segundos.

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
