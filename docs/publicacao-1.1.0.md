# Publicação da versão nova: web e aplicativo 1.1.0

Orientação para quem publica. A ordem importa: **web e API primeiro, lojas
depois**. O aplicativo 1.1.0 mostra o painel da web; se for para as lojas antes,
os planos aparecem dentro dele e o botão "Sair" não funciona.

## Endereço de testes

Use https://agendar-web-dev.onrender.com (API em
`https://agendar-api-dev.onrender.com`), que atualiza sozinho a cada mudança na
`dev`. Em 31/12/2026, o `dev.agendar.tec.br` ainda servia a versão de 18/12.
O primeiro acesso pode levar perto de 1 minuto: o plano grátis do Render dorme.

## Parte 1: web e API

### Antes de juntar o PR `dev` → `main`

O Coolify está documentado como deploy manual, mas isso não foi confirmado
agora. Trate o merge como se já publicasse.

1. **Cópia do banco de produção** (`pg_dump`) feita e guardada fora da VPS.
2. **Variáveis da API** (`agendar-api-prod`, no Coolify):

| Variável | Situação | Sem ela |
|---|---|---|
| `DATABASE_URL`, `JWT_SECRET`, `FRONTEND_URL`, `RESEND_EMAIL` | já existiam | a API não sobe |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | já existiam | planos e checkout desligados |
| `FIREBASE_SERVICE_ACCOUNT_KEY_ENCODED_JSON` | já existia | sem avisos no aplicativo |
| `RESEND_API_KEY` | já existia | sem e-mail; "esqueci a senha" não chega |
| `ZAPI_INSTANCE_ID`, `ZAPI_TOKEN`, `ZAPI_CLIENT_TOKEN` | **conferir**: em 10/11 a Z-API não estava ativa em produção | sem WhatsApp ao cliente |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` (mín. 8) | **nova** | não cria o login de `/admin/login` |
| `MERCADO_PAGO_CLIENT_ID`, `MERCADO_PAGO_CLIENT_SECRET` | **nova** | pagamento online das lojas não aparece |

   - Não troque o `JWT_SECRET`: derruba os logins e desconecta as contas do
     Mercado Pago.
   - Não defina `MERCADO_PAGO_TEST_MODE` em produção.
   - `VAPID_*` é opcional: a API gera as chaves e guarda no banco.
3. **Z-API:** com as três chaves, confirmação, lembrete (1 hora antes) e
   cancelamento saem **ligados em todas as lojas** e vão para clientes reais.
   Não use a mesma instância em testes e produção.
4. **Mercado Pago** (se for ligar agora): cadastrar
   `https://agendar.tec.br/app/mercado-pago` como URL de redirecionamento e
   `https://api.agendar.tec.br/webhook/mercado-pago` como webhook. Detalhes em
   [`deploy-render.md`](deploy-render.md#mercado-pago).
5. **Stripe:** o registro do projeto diz que produção usa a conta **sandbox**.
   Se ainda for assim, a assinatura do Agendar não cobra de verdade. Confirme
   com o Silvio se é para passar às chaves reais agora. A troca exige também
   webhook e planos criados na conta real. O `seed-plans` arquiva todos os
   produtos ativos da conta: não rode sem ler
   [`deploy-coolify.md`](deploy-coolify.md#stripe-compartilhado-entre-prod-e-dev).
6. **Variáveis da web** (`agendar-web-prod`): `VITE_API_URL` =
   `https://api.agendar.tec.br`. É usada na montagem: mudou, precisa de rebuild.

### Publicar

1. Tirar o PR do rascunho e juntar.
2. Deploy da **API** primeiro. As 27 mudanças do banco (0005 a 0031) rodam
   sozinhas ao subir. Espere "Migrations aplicadas com sucesso" no log e
   `https://api.agendar.tec.br/health` responder.
3. Deploy da **web**, com rebuild.

### Conferir em produção

- Login de dono e de profissional; agenda, relatórios e comanda.
- Agendamento pelo link público, com o aviso ao dono.
- "Esqueci a senha" chegando por e-mail.
- `/admin/login`.
- Minha loja > Mensagens sem aviso amarelo (Z-API ligada).
- **O aplicativo que já está nas lojas** (1.0.1), que continua em uso até cada
  pessoa atualizar.

### Se der errado

Volte API e web para o deploy anterior no Coolify. As mudanças do banco só
acrescentam tabelas e colunas e preenchem dados; não apagam nada. No ensaio, a
API antiga respondeu às mesmas consultas com o banco já atualizado. Não foi
testado com vendas e assinaturas novas já gravadas. Só restaure a cópia do
banco em último caso: ela perde o que entrou depois.

### O que já foi ensaiado (31/12/2026)

Em um banco local com dados de exemplo, não em uma cópia de produção:

- As 27 mudanças aplicadas de uma vez sobre o banco da `main`.
- 37 consultas feitas pelo aplicativo antigo: mesmos status e nenhum campo a
  menos na API nova. Concluir, cancelar, cadastrar cliente e categoria e
  registrar o aparelho também funcionaram.
- Profissionais já cadastrados mantiveram agenda e relatórios próprios. Já um
  profissional **criado pelo aplicativo antigo** depois da publicação nasce sem
  permissões; o dono as marca na web.
- Montagem da web e da API, e do código do aplicativo para Android, sem erro.
  O aplicativo **não** foi testado em aparelho, nem compilado para iPhone.

## Parte 2: aplicativo

### Tem de ser atualização, não aplicativo novo

| | Valor |
|---|---|
| Identificador (Android e iOS) | `br.tec.agendar`, o mesmo da versão 1.0.1 |
| App Store Connect | app `6827653510` |
| Projeto EAS | `dc3cceea-211d-4060-811c-4674385e6b23` |
| Versão | 1.0.1 → **1.1.0** |
| Número interno | o EAS aumenta sozinho (`autoIncrement`) |

Use a mesma conta de cada loja e a mesma chave de assinatura do Android (a que
está no EAS). **Não gere outra.** Criar um aplicativo novo pode trazer de volta
os 14 dias de teste do Google. No Play Console, confira se "Criar nova versão"
está liberado em Produção.

### 1. Testar em aparelho real

Em `apps/agendar-mobile`, com a `main` atualizada:

```bash
eas build --platform all --profile preview
```

O perfil `preview` instala o "Agendar Dev" ao lado do oficial e abre o endereço
de testes do Render. No iPhone, o aparelho precisa estar registrado no EAS
(`eas device:create`). O aviso só chega se a API do Render tiver a chave do
Firebase.

Conferir em um Android e em um iPhone: login e sair, aviso recebido e tocado,
foto do logo (galeria e câmera), PDF, impressão, Mercado Pago, teclado, botão
voltar, sem internet, exclusão de conta (com conta de teste).

### 2. Gerar e enviar a versão das lojas

Só depois da Parte 1 no ar:

```bash
eas build --platform all --profile production
eas submit --platform android --profile production --id <BUILD_ANDROID>
eas submit --platform ios --profile production --id <BUILD_IOS>
```

- **Android:** vai para o **teste interno** (`track: internal`). Instale por lá,
  confira com a produção e use **Promover versão > Produção**.
- **iPhone:** vai para o **TestFlight**. Confira por lá, crie a versão 1.1.0 no
  App Store Connect, escolha o build e envie para revisão.

### 3. Fichas das lojas

- Novidades: texto em [`lojas.md`](lojas.md#versão-110-painel-da-web-no-aplicativo).
- Capturas de tela novas: o visual mudou.
- Rever Segurança dos dados (Google) e Privacidade (Apple) com
  [`lojas.md`](lojas.md).
- Conta de revisão `revisao@agendar.tec.br`: confirmar que entra em produção,
  com assinatura ativa e agendamentos.

### Notas para o revisor da Apple

O risco maior é a regra 4.2 (aplicativo que parece só um site). Troque os
`<...>` e confira cada recurso no aparelho antes de enviar:

```
Agendar is a management tool for appointment-based businesses in Brazil. This is an update to the existing app: business owners and professionals now get the full management panel (agenda, customer tabs, cash register, products, expenses and reports).

Native features: login, push notifications for bookings (tapping one opens the agenda), printing, sharing PDF reports through the iOS share sheet, photo library and camera for store images, connection-error screen, and account deletion.

Demo accounts, with sample data:
- Owner: <email> / <password>
- Professional (own agenda and earnings only): <email> / <password>

Account deletion: open the panel menu and choose "Excluir conta" (owner account; permanent).

Business accounts are created and subscribed on our website. The iOS app offers no registration and does not sell or link to Agendar subscriptions. Payments handled in the panel are for in-person services the business provides to its own customers.
```

## Quem faz o quê

| Quem | O quê |
|---|---|
| Desenvolvedor | Cópia do banco, variáveis, deploy, builds, testes em aparelho, envio às lojas |
| Silvio | Conferir o endereço de testes, decidir Stripe real e Mercado Pago, dar o "pode publicar" |
