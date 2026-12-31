# Employees (Profissionais)

Gerenciamento de profissionais/funcionários do estabelecimento.

## Modelo

```
Employee
├── name, email, phone, avatar, bio
├── password: Hash bcrypt (para login do employee)
├── active: Status do funcionário
├── salary: Salário mensal em reais (null = só comissão), em centavos na API
├── color: Hex escolhido pelo partner (uma das 20 de `utils/employee-colors.ts`)
└── establishmentId: Estabelecimento

EmployeeService (Serviços que o funcionário presta)
├── employeeId
├── serviceId
├── commission: Decimal 0-1 (ex: 0.25 = 25%)
└── active
```

## Regras de Negócio

### Comissão por Serviço:
- Cada funcionário pode ter comissão diferente por serviço
- Comissão recebida como percentual string ("25")
- Convertida para decimal no DB (0.25)
- Gravada no agendamento ao concluir (`appointments.commission_rate`): mudar o percentual só vale para os próximos

### Associação de Serviços:
- Operação de **replace**: deleta todas associações e recria
- Permite desativar serviço sem remover (`active: false`)

### Validação de Agendamento:
- Antes de criar agendamento, verifica se funcionário presta o serviço
- Busca em `employeeServices` por `employeeId + serviceId`

### Exclusão (`utils/archive.ts`):
- `DELETE /employees/:id` não apaga a linha: marca `deleted_at`, limpa dados pessoais e acesso, cancela os agendamentos em aberto e apaga serviços e bloqueios. Os atendimentos feitos continuam nos relatórios
- Toda consulta que lista ou edita profissionais filtra `deleted_at IS NULL`. Serviços seguem a mesma regra

### Salário:
- Só sai em `GET /employees/:id` (só do dono); `GET /employees` não devolve, porque o profissional pode ter acesso à lista
- O que entra nas despesas é `employee_salaries`, atualizado por `utils/payroll.ts` ao criar, editar, ativar, desativar ou excluir. Vale do mês atual em diante; os meses anteriores não mudam

### Cor do Profissional:
- Escolhida pelo partner no cadastro/edição (web e mobile), sem sorteio
- Validada com `z.enum(EMPLOYEE_COLORS)`; default `#3b82f6`
- Web e mobile espelham a lista em `employeeColorOptions`; ao mudar uma cor, atualizar os três
- Retornada em `GET /employees`, `GET /employees/:id` e em `professional.color` de `GET /appointments`

## Bloqueios de Disponibilidade

### Bloqueios Manuais (`employeeTimeBlocks`):
- Datas/horas específicas
- `startsAt`, `endsAt`: Timestamps completos

### Bloqueios Recorrentes (`employeeRecurringBlocks`):
- Padrões semanais (ex: "não trabalho segunda à tarde")
- `weekday`: 0=Domingo, 1=Segunda... (padrão JS)
- `startTime`, `endTime`: Horas do dia

Ambos são checados na criação de agendamento.

## Criação de Employee com Conta de Acesso

Ao criar um employee, o partner informa email (obrigatório) e senha:
- Email é normalizado para lowercase
- Senha é hashada com bcrypt (10 salt rounds)
- Validação de unicidade: email não pode existir em `partners` nem em outros `employees` com senha
- Employee pode então fazer login no mesmo endpoint `/login`

## Rotas Employee Self (`routes/employee/`)

Endpoints exclusivos para employees autenticados (usa `employee-auth` middleware):
- `GET /employee/me` — perfil do employee + dados do establishment
- `GET /employee/appointments` — agendamentos do employee (paginado, com filtros)
- `GET /employee/earnings` — faturamento e comissão do employee no período

## Permissões

- `employees.permissions` (text[]): áreas que o dono libera no cadastro
  (`utils/employee-permissions.ts`): minha_agenda, agenda, fechar_comanda,
  excluir_servicos, telefone_clientes, bloquear_horarios, meus_relatorios,
  caixa, clientes, excluir_clientes, vender_produtos, produtos, servicos, assinaturas, relatorios, loja.
- "minha_agenda" (agenda só dos próprios atendimentos) e
  "meus_relatorios" (`/employee/earnings` e `/employee/appointments`) não
  vêm marcadas: o dono escolhe; sem elas o profissional não vê esses dados.
  `middlewares/employee-auth.ts` checa as rotas `/employee/*`, menos
  `GET /employee/me`.
- A migration 0022 deu essas duas áreas a quem já estava cadastrado sem
  nenhuma, para não perder o acesso que tinha antes das permissões.
- "vender_produtos" é vender no balcão e incluir ou tirar produto da comanda.
  Sem ela a comanda ainda mostra e recebe o que já estava lançado. "produtos"
  é só cadastro e estoque. "caixa" também tira e recebe itens já lançados.
- "fechar_comanda": concluir e receber (também vem com "caixa").
  "excluir_clientes": `DELETE /customers/:id`; "clientes" não apaga.
  "bloquear_horarios": as rotas de `employee-blocks`, só com o próprio id.
- "telefone_clientes" (também vem com "clientes") não libera rota: sem ela,
  agenda, caixa e `/employee/appointments` devolvem o celular vazio, e a busca
  da venda e os assinantes devolvem só o final (`maskCustomerPhone`).
- A migration 0030 deu a quem já estava cadastrado o que ele já podia fazer
  antes de virar permissão; "bloquear_horarios" é novo e não veio marcado.
- `middlewares/auth.ts` libera ao profissional as rotas fixas
  (`EMPLOYEE_ALLOWED_ROUTES`) mais as rotas das áreas dele.
- Com "agenda" ou "caixa", `getCurrentEstablishmentId` não devolve
  `employeeId` (visão do salão todo); `actorEmployeeId` continua sendo quem
  está logado (vendedor do produto, nome no caixa).
- Cadastro de profissionais e permissões continua só do dono.
