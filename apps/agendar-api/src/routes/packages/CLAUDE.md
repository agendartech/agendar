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
- Só com `establishments.packages_enabled` (padrão desligado; a migração 0019
  liga nas lojas que já tinham pacote).
- Cliente escolhe pelo link (`POST /public/:slug/packages/:packageId/buy`,
  nome + celular) ou o dono vende no painel (`POST /packages/purchases`).
  Cria `customerServicePackage` com `paid = false`, `totalSessions` = soma das
  quantidades dos itens. Uma compra pendente por pacote e cliente.
- O cliente agenda pela lista normal: agendamento de serviço do pacote se
  prende a ele mesmo sem pagar (`findCoveringPackage`, pago primeiro). A
  comanda cobra o preço do pacote uma vez, no primeiro item dele; os outros
  itens saem como `package` R$ 0. Concluir a primeira sessão marca pago,
  desconta a sessão e prende ao pacote os outros agendamentos já marcados
  (`linkScheduledToPackage`, menos os do dia da comanda).
  O valor cobrado vai para `club_payments` (`recordPackagePayment`), como em
  quem paga antes, e a primeira sessão também sai como `package` R$ 0.
- Comissão: cada sessão concluída paga valor pago ÷ sessões × comissão do
  pacote (`packages.commission`), gravada no agendamento.
- Pagamento online pelo link (`routes/online-payments`) ativa a compra na
  hora; `/buy` recusa quando a loja só aceita online. `canceledAt`: compra
  paga e cancelada, com a parte não usada devolvida.
- Quem paga antes: `POST /packages/purchases/:id/payments` (dono) marca pago,
  lança o valor em `club_payments` (`planName = "Pacote: ..."`, entra no
  faturamento e no caixa) e prende os agendamentos marcados. Pacote já pago
  não é cobrado na comanda, então o valor nunca entra duas vezes.
- `DELETE /packages/purchases/:id` (dono) e
  `POST /public/:slug/packages/:packageId/cancel` (cliente, pelo celular):
  cancelam compra ainda não paga. Agendamentos presos a ela continuam
  marcados, soltos do pacote (preço avulso).
- `GET /packages/purchases`: pendentes e ativos com saldo.
- `GET /public/:slug/packages/me`: serviços com saldo pago e pendentes (preço,
  serviços, `booked`) para o selo do link.

### Uso do Pacote:
- Ao completar agendamento: registra uso e decrementa `remainingSessions`.
- Pacote mais antigo primeiro (`orderBy purchasedAt`); assinatura que cobre o
  serviço vem antes do pacote.
- Pacotes antigos criados por `/appointments/use-package` seguem o mesmo
  caminho da comanda (cobrados uma vez, marcados pagos ao concluir).
