# Agendar

Plataforma SaaS multi-tenant para agendamento de serviços, para qualquer negócio que atende com hora marcada.

Nos textos para o usuário, não usar "salão": no painel do dono, "seu negócio"; nas telas do cliente final, "estabelecimento".

## Ambiente

**Status**: Em desenvolvimento (sem usuários reais), mas já implantado

- Pode limpar dados do banco sem preocupação
- Pode atualizar/recriar tabelas livremente
- Dados são de teste
- Stripe roda em conta **sandbox**

Existem dois ambientes no ar, em uma VPS com Coolify:

| Ambiente | Web | API | Branch |
|---|---|---|---|
| production | https://agendar.tec.br | https://api.agendar.tec.br | `main` |
| dev | https://dev.agendar.tec.br | https://api.dev.agendar.tec.br | `dev` |

Detalhes de infraestrutura, decisões e armadilhas conhecidas:
[`docs/deploy-coolify.md`](docs/deploy-coolify.md). **Leia antes de mexer em
Dockerfile, variáveis de ambiente ou qualquer coisa de deploy.**

## Domínio do Negócio

O sistema permite que **Partners** (donos de negócio) gerenciem seus **Establishments** (estabelecimentos/filiais), onde **Employees** (profissionais) prestam **Services** (serviços) para **Customers** (clientes) através de **Appointments** (agendamentos).

### Modelo Multi-Tenancy

```
Partner (Dono da conta) — acesso total
  └── Establishments (1 ou mais filiais)
       ├── Employees (Profissionais) — acesso operacional (apenas dados próprios)
       │    └── Services que prestam (com comissão individual)
       ├── Services (Catálogo de serviços)
       ├── Packages (Pacotes de serviços)
       ├── Loyalty Programs (Programas de fidelidade)
       └── Customers (Clientes - identificados por telefone)
            └── Appointments (Agendamentos)
```

### Permissionamento (Roles)

2 níveis de acesso:
- **Partner (Dono)**: Acesso total — métricas, financeiro, gestão completa
- **Employee (Profissional)**: Acesso operacional — visualiza apenas seus próprios agendamentos, comissões e ganhos

Employee **não** pode ver: faturamento total, dados de outros funcionários, config do negócio, plano, pacotes, fidelidade, relatórios gerenciais.

O Partner cria a conta do Employee (email + senha) ao cadastrar o profissional. Login unificado no mesmo endpoint.

## Stack Tecnológica

- **API**: Fastify + TypeScript + Drizzle ORM + PostgreSQL
- **Web**: React 19 + TanStack Router/Query + Tailwind CSS 4
- **Mobile**: React Native + Expo + React Native Firebase
- **Pagamentos**: Stripe (plano do estabelecimento no Agendar) e Mercado Pago (cliente final paga pacote e assinatura na conta da loja)
- **Email**: Resend API
- **Notificações Push**: Firebase Cloud Messaging

## Convenções de Código

- **Formatter**: Biome
- **Line width**: 80 caracteres
- **Indentation**: 2 espaços
- **Path Aliases**: `@/*` → `./src/*`

### Commits

- **Não incluir** `Co-Authored-By` do Claude Code nos commits
- Mensagens em português ou inglês, concisas

### Convenções de Dados

| Tipo | Convenção |
|------|-----------|
| Timestamps | ISO 8601 com timezone |
| Datas | String "YYYY-MM-DD" |
| Preços | Decimal como string (ex: "10.50") |
| Centavos | Inteiro (1050 = R$10,50) |
| Dinheiro na tela | Sempre com duas casas (650,00). Exceção: barras e escala da Receita Diária, com uma (650,0) |
| Comissão | Decimal 0-1 no DB, percentual no front (0.15 ↔ "15") |

### Utilitários de Conversão

```typescript
// Preços
centsToReais("1050") // "10.50"
reaisToCents(10.50)  // "1050"

// Comissão
commissionToDb("25")    // "0.25"
commissionToFront(0.25) // "25"
```

## Modelo de Negócio SaaS

Planos por quantidade de profissionais:
- 1 Profissional: R$ 79,90/mês
- 2-7 Profissionais: R$ 99,70/mês
- 8-15 Profissionais: R$ 164,90/mês
- 15+ Profissionais: R$ 219,90/mês

Descontos: Semestral 10% | Anual 20%

## Fluxos Críticos

### Booking Público (Cliente)
1. Cliente acessa `/public/{establishment-slug}`
2. Seleciona serviço, profissional, data/hora
3. Sistema valida disponibilidade e conflitos
4. Cria appointment e notifica estabelecimento via Firebase

### Completar Agendamento (Partner)
1. Marca appointment como "completed"
2. Sistema processa pacotes (se usado) ou pontos de fidelidade
3. Registra pagamento e calcula comissão do profissional

## Documentação (CLAUDE.md)

Arquivos `CLAUDE.md` documentam contexto específico de cada módulo/pasta.

### Regras

- **Autocontido**: Cada arquivo deve ser compreensível sem depender de outros CLAUDE.md
- **Específico**: Documentar apenas o que é relevante para aquele escopo
- **Atualizado**: Manter sincronizado com o código (remover referências obsoletas)
- **Sem duplicação**: Não repetir informações do CLAUDE.md raiz

### Estrutura Sugerida

```markdown
# Nome do Módulo

Breve descrição do propósito.

## Endpoints / Componentes / Schema
(o que existe neste módulo)

## Fluxos
(como as coisas funcionam)

## Regras de Negócio
(validações, constraints, comportamentos especiais)
```
