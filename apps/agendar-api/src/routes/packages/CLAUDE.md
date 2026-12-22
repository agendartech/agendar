# Packages (Pacotes de Serviços)

Bundles de serviços vendidos como pacote.

## Modelo

```
Package (Definição do pacote)
├── name, price, commission, description, image
├── active: Status
└── packageItems: PackageItem[] (serviços incluídos)

PackageItem (Itens do pacote)
├── packageId: Pacote pai
├── serviceId: Serviço incluído
└── quantity: Quantidade de sessões

CustomerServicePackage (Pacote comprado pelo cliente)
├── customerId: Cliente que comprou
├── servicePackageId: Pacote original
├── totalSessions: Total de sessões disponíveis
├── remainingSessions: Sessões restantes
├── paid: Se foi pago
├── expiresAt: Data de expiração (opcional)
└── purchasedAt: Data da compra
```

## Regras de Negócio

### Criação de Pacote:
- Preço recebido em centavos, convertido para reais no DB
- Comissão recebida como percentual ("25"), convertida para decimal (0.25)

### Compra (mesmo fluxo da assinatura) — `utils/package-purchase.ts`
- Cliente compra pelo link (`POST /public/:slug/packages/:packageId/buy`,
  nome + celular) ou o dono vende no painel (`POST /packages/purchases`).
- Cria `customerServicePackage` com `paid = false` (aguardando pagamento),
  `totalSessions` = soma das quantidades dos itens. Uma compra pendente por
  pacote e cliente.
- `POST /packages/purchases/:id/payments` (dono): marca `paid = true`, lança o
  valor em `club_payments` (`planName = "Pacote: ..."`, entra no faturamento e
  no caixa do dia) e prende ao pacote os agendamentos já marcados dos serviços
  dele que a assinatura não cobre.
- `DELETE /packages/purchases/:id`: cancela compra pendente sem agendamento.
- `GET /packages/purchases`: pendentes e ativos com saldo.

### Uso do Pacote:
- Só pacote pago entra no agendamento: todas as sessões são agendadas pela
  lista de serviços normal e saem do saldo (`utils/package-coverage.ts`).
- Ao completar agendamento: registra uso e decrementa `remainingSessions`.
- Compat: pacotes antigos criados por `/appointments/use-package` (sem
  pagamento) são cobrados na comanda da primeira sessão e marcados pagos ao
  concluir; esse pagamento entra pelo agendamento, não por `club_payments`.
