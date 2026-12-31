# Public Routes (Booking Público)

Endpoints públicos para clientes fazerem agendamentos sem autenticação.

## Acesso via Slug

O estabelecimento é identificado pelo **slug** na URL:
```
GET /public/{slug}
GET /public/{slug}/services
GET /public/{slug}/professionals
```

O slug é uma string URL-friendly única (ex: "salao-beleza-sp").

## Endpoints Disponíveis

### Informações do Estabelecimento:
- `GET /:slug` - Info básica + horários de funcionamento
- `GET /:slug/manifest.webmanifest` - Atalho do link do cliente, com nome e logo da loja
- `GET /:slug/painel.webmanifest` - Atalho do painel (abre `/app`), com nome e logo da loja
- `GET /:slug/services` - Catálogo de serviços
- `GET /:slug/professionals` - Profissionais disponíveis
- `GET /:slug/packages` - Pacotes de serviços com `items` (serviço e quantidade); lista vazia quando o dono desligou os pacotes (`establishments.packages_enabled`)

- `GET /:slug/products` - Produtos à venda; lista vazia com a venda desligada (`establishments.products_enabled`)

### Booking:
- `POST /appointments` - Criar agendamento (usa Customer Auth via headers)
- `POST /appointments/use-package` - Agendar usando pacote
- `PATCH /:slug/appointments/:id/cancel` - Cliente cancela; só agendado e antes do horário começar. Avisa o dono e o profissional (`utils/notify-canceled-appointment.ts`)

Os dois `POST` recusam horário que já passou, fora do expediente ou na pausa,
e profissional, serviço ou pacote de outra loja (`utils/business-hours.ts`).

### Cliente:
- `POST /customers/:slug` - Criar cliente; se já existe, só completa os campos vazios (sem login não troca dado existente)
- `GET /customers/verify` - Verificar se cliente existe por telefone (sem dados pessoais além do nome e do dia/mês do nascimento)

### Fidelidade:
- `GET /loyalty-programs` - Programas de fidelidade do estabelecimento

## Identificação do Cliente

Cliente identificado por **telefone + estabelecimento**:
```typescript
// Query params
phone: string  // Número de telefone
slug: string   // Slug do estabelecimento
```

## Verificação de Pacotes

Ao verificar cliente, retorna se tem pacote disponível:
- `paid: true`
- `remainingSessions > 0`
- Não expirado (`expiresAt > now` ou null)

## Sem Autenticação JWT

Rotas públicas não usam JWT. Autenticação via:
- Header `x-customer-phone`
- Header `x-establishment-id`
