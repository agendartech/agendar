# Deploy (Render) — ambiente de dev

Alternativa ao Coolify para o ambiente de **dev**, definida em
[`render.yaml`](../render.yaml) na raiz do repositório. O Coolify
(`docs/deploy-coolify.md`) continua sendo o ambiente de produção.

## O que o Blueprint cria

| Recurso | Tipo | URL esperada |
|---|---|---|
| `agendar-api-dev` | Web Service (Docker, `apps/agendar-api`) | https://agendar-api-dev.onrender.com |
| `agendar-web-dev` | Web Service (Docker, `apps/agendar-web`) | https://agendar-web-dev.onrender.com |
| `agendar-db-dev` | Postgres | interno |

- Os dois serviços seguem a branch `dev` e fazem deploy a cada commit
  (`autoDeployTrigger: commit`). É isso que o Coolify não tinha.
- Usam os mesmos Dockerfiles do Coolify. As migrations rodam no boot da API.
- `DATABASE_URL` vem do Postgres do Blueprint e `JWT_SECRET` é gerado sozinho.
- Região `virginia` (o Render não tem região no Brasil).

## Primeira vez

1. Entrar em https://dashboard.render.com com a conta do GitHub.
2. **New > Blueprint**, escolher o repositório `agendartech/agendar` (pode
   ser preciso autorizar o Render a ver a organização `agendartech`).
3. Branch: `dev`. O Render lê o `render.yaml` e lista os 3 recursos.
4. Ele pede as variáveis marcadas `sync: false`. Pode deixar em branco e
   preencher depois.
5. **Apply**.

Se o Render avisar que um nome já está em uso e criar o serviço com outro
endereço, ajuste `FRONTEND_URL` (na API) e `VITE_API_URL` (no site) para os
endereços reais.

## Chaves a preencher

Em cada serviço > **Environment**. A API sobe sem elas: cada chave ausente
só desliga o seu recurso (pagamento, push, email) e gera um aviso `[env] ...
ausente` no log do boot.

| Serviço | Variável | Necessária para | Origem |
|---|---|---|---|
| API | `STRIPE_SECRET_KEY` | planos e checkout | Stripe (sandbox) |
| API | `STRIPE_WEBHOOK_SECRET` | confirmar pagamentos | novo endpoint de webhook apontando para `https://agendar-api-dev.onrender.com/webhook/stripe` |
| API | `FIREBASE_SERVICE_ACCOUNT_KEY_ENCODED_JSON` | push no celular | `base64 -i service-account.json \| tr -d '\n'` |
| API | `RESEND_API_KEY` | emails (ex.: recuperar senha) | Resend |
| API | `ZAPI_*` | WhatsApp | Z-API (WhatsApp) |
| API | `CORS_ORIGINS` | opcional | origens extras, separadas por vírgula |
| Web | `VITE_STRIPE_PUBLISHABLE_KEY` | opcional (hoje não é usada pelo site) | Stripe (sandbox) |

Depois de mudar uma `VITE_*`, faça **Manual Deploy** no site: ela entra no
build, não basta reiniciar.

## Limites do plano grátis

- Os serviços dormem após ~15 min sem acesso; a primeira visita depois disso
  demora perto de 1 minuto.
- O Postgres grátis expira depois de um tempo (ver
  https://render.com/docs/free). Para manter, trocar `plan` por um pago.
- O banco do Render começa vazio: é um ambiente novo, sem os dados do Coolify.

## Sem Stripe e sem Resend

Para o ambiente de teste funcionar antes das chaves:

- **Sem `RESEND_API_KEY`**: nenhum email sai. O conteúdo (inclusive o código
  de 6 dígitos do cadastro e o link de nova senha) aparece no log da API, em
  uma linha `[email desligado] para ... | assunto | texto`. No Render:
  `agendar-api-dev` > Logs, buscar por `email desligado`.
- **Sem `STRIPE_SECRET_KEY`**: o cadastro cria o cliente só no banco e um
  teste grátis local de 30 dias (plano "Teste sem Stripe"), então o painel
  abre normalmente. Checkout e portal de pagamento não funcionam.

## Log do primeiro boot

Um `NOTICE` com `routine: 'transformCreateStmt'` antes de "Migrations
aplicadas com sucesso" é normal: é o Postgres avisando que o schema de
controle do Drizzle já existe. Não é erro.
