# Web - Agendar

Frontend React para o painel administrativo e booking público.

## Comandos

```bash
bun run dev      # Desenvolvimento (porta 3000)
bun run build    # Build de produção
bun run preview  # Preview do build
```

## Stack

- **Framework**: React 19
- **Router**: TanStack Router (file-based)
- **State/Data**: TanStack Query
- **Forms**: React Hook Form + Zod
- **Styling**: Tailwind CSS 4 + shadcn/ui
- **Charts**: Relatórios no mesmo modelo do app mobile (`chart-card`, `pie-chart-card`, `horizontal-bar-chart`, `column-chart`); Recharts nas roscas e no admin
- **Pagamentos**: Stripe React

## Rotas (TanStack Router)

File-based routing em `src/pages/`:
- `$slug/` - Rotas públicas de booking (por slug do estabelecimento)
- `_auth/` - Rotas autenticadas (painel admin)
- `_marketing/` - Landing pages públicas
- `app/` - App principal autenticado
- `checkout/` - Fluxo de pagamento

## Padrões

### Data Fetching (TanStack Query):
```typescript
const { data, isLoading } = useQuery({
  queryKey: ["appointments", establishmentId],
  queryFn: () => getAppointments(establishmentId)
})
```

### Forms (React Hook Form + Zod):
```typescript
const form = useForm<FormData>({
  resolver: zodResolver(formSchema)
})
```

### HTTP Client:
Axios configurado em `src/http/` com interceptors para:
- Token JWT automático
- Header `x-establishment-id`

### Largura das telas do painel:
- A partir de `lg` (1024 px) as telas de `app/` ocupam a largura toda, sem coluna central: use `lg:max-w-none` e distribua o conteúdo em colunas. Abaixo disso, a coluna estreita continua
- Formulários de página usam `WIDE_FORM` (`lib/form-layout.ts`): duas colunas no computador, botões no último filho. Em janelas (Dialog), coluna simples
- O agendamento e a lista de serviços do link do cliente são os mesmos do painel: só alargam com `staff` ou `onSelect`

### Janelas e teclado do celular (`lib/dialogs-above-keyboard.ts`):
- Com o teclado aberto, `DialogContent` e `AlertDialogContent` sobem para a parte visível e rolam por dentro (`html[data-keyboard]` em `index.css`). Vale para toda janela nova que use esses componentes

### Feedback ao usuário (toast):
- `Toaster` (sonner) montado em `app.tsx`. Tocar no aviso fecha: no celular o toque pausaria o tempo dele para sempre
- Erro de mutation: o `QueryClient` mostra toast global via `getErrorMessage()` (`lib/error-message.ts`)
- **Armadilha**: um `onError` definido no próprio `useMutation` **substitui** o global. Se definir um, chame `toast.error(getErrorMessage(error))` dentro dele
- Ação concluída (criar, editar, excluir): `toast.success("... com sucesso!")` logo após o `await mutateAsync(...)`
- Loading manual (`setIsLoading`) deve ser resetado em `finally`, senão o botão trava após erro

## Autenticação e Permissionamento

- Token JWT + role armazenados em cookies (`js-cookie`)
- Interceptor adiciona token em requests
- `useAuth()` retorna `{ isAuthenticated, partner, employee, role, isLoading }`
- Role `"partner"` ou `"employee"` — determina layout e acesso

### Route Guards (`lib/route-guards.ts`):
- `requireAuth` — redireciona para `/login` se não autenticado
- `requirePartner` — redireciona para `/app` se role é employee

### Navegação por Role:
- **Partner**: Agenda, Relatórios gerenciais, Profissionais, Categorias, Serviços, Clientes, Pacotes, Fidelidade, Loja
- **Employee**: Minha Agenda (`/app`), Meus Relatórios (`/app/my-dashboard`)

### Volta ao painel (`lib/open-at-dashboard.ts`):
- Aba em `/app/*` reaberta na mesma tela após 30 min fora volta para `/app` (o Safari guarda o último endereço). Não vale com campo preenchido ou janela aberta, nem para link novo ou aviso tocado (`public/sw.js` manda uma mensagem à aba)

### Rotas protegidas:
- `requirePartner`: employees, expenses, packages, loyalty-programs e sub-rotas (só o dono)
- `requireArea(...areas)` (basta uma): agenda (minha_agenda, agenda ou caixa), my-dashboard (meus_relatorios), dashboard, services, categories, customers, products, products/sell (vender_produtos), my-blocks (bloquear_horarios), club, cash-register e store. O dono sempre entra; o profissional entra se o dono liberou a área na aba "Permissões" do cadastro dele (`lib/employee-permissions.ts`, mesma lista da API). Com "agenda" ou "caixa", a agenda do profissional mostra o salão todo. As páginas também usam `components/area-gate.tsx`, que confere depois que o login carrega

## Cadastro de profissional (`app/employees`)

- Ao salvar um novo profissional, `POST /employees` devolve `employeeId` e a página abre `/app/employees/:id?tab=services&cadastro=1`
- Com `cadastro=1`, a aba Serviços mostra "Passo 2 de 3" e o botão "Continuar para permissões"; a aba Permissões mostra "Passo 3 de 3" e "Salvar e concluir", que volta para a lista. Os dois passos têm "Pular"
- Aba Serviços: "Salvar serviço" grava na hora; mudar a comissão (ao sair do campo), marcar "Ativo" e remover (com "Desfazer") também. Tudo passa por `useSaveEmployeeServices`, que envia a lista inteira, um envio por vez
- As permissões não ficam mais no formulário de criação, só na aba Permissões

## Agenda (`app/agenda`)

- Cartões do dia: faixa de dias (ou "Outra" data), botões de status com contagem (padrão "A atender"; concluídos e cancelados ficam em botões próprios), nome do profissional em um retângulo na cor dele (`textColorOn` escolhe o texto claro ou escuro), sem valores financeiros, linha "Agora" e ações no cartão (Marcar como pronto, Comanda, WhatsApp, Cancelar). Não há check-out avulso: "Pronto" só avisa que o serviço foi feito (sem pagamento) e o atendimento é concluído ao fechar a comanda, onde os prontos já vêm selecionados e os outros ficam em aberto ou são excluídos com motivo (é o mesmo cancelamento). Cancelar e Excluir só aparecem para o dono e para quem tem a permissão "Excluir serviços"; Comanda, com "Fechar comanda e receber" ou "Caixa"; WhatsApp, com "Telefone dos clientes" ou "Clientes" (a API manda o celular vazio). O dono vê quem cancelou, quando e o motivo no cartão, em "Cancelados"
- Busca o dia inteiro (`perPage` 500) a cada 10s e filtra status, profissional e busca no próprio front
- "+ Incluir na agenda" (no topo, não flutua) abre `app/agenda/new`: só a lista de serviços do link e, depois, o `SchedulingFromService` com a prop `staff`. Nesse modo os dados do cliente começam em branco, o cliente lembrado no aparelho não é usado nem trocado, o nascimento é opcional e os avisos do cliente não são ativados neste aparelho

## Planilha do profissional (`components/employee-services-dialog.tsx`)

- Abre ao tocar em um nome de "Receita por Profissional" (`/app/dashboard?tab=employees`), no período do filtro
- "Baixar PDF": `lib/employee-services-pdf.ts` (jsPDF), carregado só ao abrir a planilha e antes do toque, porque o iPhone recusa compartilhar arquivo que demora a ficar pronto
- "Enviar por WhatsApp": no celular compartilha o PDF e a pessoa escolhe o contato; no computador abre a conversa com o profissional (`lib/whatsapp.ts`) com o resumo e baixa o PDF para anexar

## Despesas (`app/expenses`)

- Só do dono. Um mês por vez: fixas e variáveis são lançadas e editadas; comissões e folha vêm calculadas de `GET /expenses`
- Relatórios: `components/financial-report-card.tsx` (Visão geral e aba Despesas) e `components/expenses-report.tsx`, escondidos do profissional mesmo com a área "relatorios"
- Datas dos filtros na URL usam `lib/parse-local-date.ts`; o `parseAsIsoDate` do nuqs lê em UTC e muda o dia no Brasil

## Avisos e link do cliente

- `components/appointment-alerts.tsx`: no painel (dono e profissional), consulta `/establishments/appointments/recent` a cada 20s; agendamento novo toca som, mostra notificação do navegador e faixa laranja no topo. A faixa some quando o agendamento é cancelado ou concluído
- `lib/customer-session.ts`: "login automático" do cliente no link público. O telefone fica no `localStorage` por slug depois do primeiro agendamento ou consulta; no próximo agendamento a etapa "Seus dados" é pulada. "Não é você?" apaga
- `customer-form.tsx` (link público): ao digitar o celular de quem já é cliente, o nome e o nascimento vêm preenchidos. O nascimento aparece como `DD/MM/••••` (a API sem login não devolve o ano), fica travado e não é reenviado
- `lib/use-customer-appointment-watcher.ts`: com o link aberto, avisa o cliente quando o salão cancela, conclui ou marca horário
- `$slug/-components/save-to-home-screen.tsx`: botão "Salvar no celular" (manifesto em `GET /public/:slug/manifest.webmanifest`)
- Aba "Produtos" (`$slug/-components/establishment-products-list.tsx`): o cliente escolhe quantidades e lança na própria comanda com nome e celular (`POST /public/:slug/products/tab`); paga no salão. Até 6 produtos, um por linha; acima disso, grade compacta com busca e "Ver mais" de 12 em 12. Tocar no produto abre a foto grande e a descrição completa. A fidelidade aparece nos cards dos serviços, não tem aba própria
- Pagamento online: `$slug/-components/plan-payment-dialog.tsx` pergunta "Pagar agora" ou "Pagar na loja" ao contratar pacote ou assinatura (sem pergunta quando a loja só aceita uma forma) e leva ao Mercado Pago. A volta (`?pagamento=&chave=`) abre `payment-return.tsx`. `online-purchases.tsx` lista as compras deste aparelho (`lib/online-purchases.ts`, `localStorage`) com cancelamento e devolução. `?aba=club` abre direto na assinatura
- QR Code do link da loja: botão em `/app/store` (aba Geral). `lib/store-qr-code.ts` desenha o PNG no aparelho, com nome e link. Só baixa com o link já salvo; no iPhone abre a lista de compartilhar ("Salvar Imagem")
- `/app/store?tab=pagamentos` (só dono; `online-payments-guide.tsx` traz os passos para conectar e, com o online ligado, para começar a vender): formas aceitas e conta do Mercado Pago, no fim da aba Geral. O que foi recebido (Pix, crédito, débito) e as devoluções ficam em `/app/dashboard?tab=online`, também só do dono. `/app/mercado-pago` é a volta da autorização da conta
- `/app/store?tab=mensagens` (só dono, `store/-components/customer-messages.tsx`): liga, desliga e edita as mensagens de WhatsApp ao cliente, com prévia. `/$slug/avisos?c=&k=` é a página do "Não quer mais receber?" que vai nas mensagens
- "Meus agendamentos" (`$slug/-components/customer-search.tsx`): abas Agendamentos, Pacotes, Fidelidade e Assinatura (`customer-club-tab.tsx`, via `GET /public/:slug/club/me`), com ícone em cima do nome no celular
- No agendamento, escolher profissional, serviço ou horário já abre o próximo passo. O calendário abre no primeiro dia com horário livre (`GET /availability/next-day`, até 60 dias à frente); trocar de profissional ou serviço procura de novo. A tela desce sozinha até o calendário e, com o dia escolhido, até os horários (`scheduling/-components/calendar-booking.tsx`). Os horários livres nunca vêm do cache e são buscados de novo a cada 30 segundos: horário cancelado volta sozinho

## Painel do administrador (`admin/`)

- Login em `/admin/login` (tabela `admins`, separada de partners). O admin é criado pela API a partir de `ADMIN_EMAIL`/`ADMIN_PASSWORD`. "Esqueceu a senha?" leva a `/admin/forgot-password`; o link do e-mail abre `/admin/reset-password?token=`
- `/admin` (Visão geral): `GET /admin/reports/overview` com período, estado e cidade. Números do negócio do Agendar (os donos de loja são os clientes): receita das assinaturas (MRR, ARR, ticket médio, receita perdida), assinantes, planos mais comprados e mais rentáveis, mapa do Brasil em blocos (`-components/brazil-tile-map.tsx`, tocar no estado filtra), cidades, 12 meses e assinantes recentes
- `/admin/partners`: lista de donos com plano e status
- `/admin/managers` (Gestores): só o administrador (`superadmin`) vê. Cadastra gestores com e-mail e senha, edita, desativa e remove. O gestor entra pelo mesmo login e só consulta Visão geral e Parceiros
- Engrenagem no topo (`-components/admin-settings-menu.tsx`): "Salvar atalho neste celular" (só em tela de toque, some quando já aberto pelo atalho) e "Sair". O atalho usa `public/admin.webmanifest`, que abre `/admin`
- `lib/home-screen.ts` e `components/home-screen-help.tsx`: lógica e passo a passo do atalho, usados pelo admin e pelo link do cliente. O painel usa `usePanelHomeScreen` com o nome e a logo da loja (manifesto em `GET /public/:slug/painel.webmanifest`). Loja sem logo e telas de login ficam com a do Agendar (`public/app.webmanifest` e `public/app-icon.png`, em fundo azul, sem transparência porque o iPhone a pinta de preto; `app-icon-maskable.png` tem a logo menor, para o Android não cortar no recorte redondo)

## Aplicativo das lojas (`lib/store-app.ts`)

- O app da Play Store e da App Store mostra este mesmo painel (`/app`) em um WebView: o que muda aqui muda nele, sem nova versão nas lojas
- `inStoreApp` diz se a página está no aplicativo. Nele **não pode aparecer** plano, preço, upgrade nem checkout do Agendar (regra da Apple e do Google). Tela nova com isso precisa conferir `inStoreApp`
- `window.print()`, download de arquivo, `navigator.share` e `navigator.clipboard` não funcionam bem no WebView: usar `sendToStoreApp`, `shareFileInStoreApp` e `copyText`
- Login, avisos (Firebase) e a janela de excluir conta são do aplicativo. `/login` só pede o login a ele

## Google (SEO)

- Título e descrição: `index.html` (lido sem JavaScript, igual em todas as páginas) e o `head` de cada rota. Os itens `data-static` do `index.html` saem quando o React monta (`pages/__root.tsx`), senão o título da rota não vale. Os textos da página inicial estão nos dois lugares
- `public/robots.txt` deixa painel, admin e checkout fora da busca; `public/sitemap.xml` lista as páginas fixas (as lojas não entram)
- `lib/seo.ts`: endereço oficial (`canonical`) sempre em `agendar.tec.br`
- `nginx.conf` manda `noindex` nos ambientes de teste (`dev.` e `*.onrender.com`). Endereço de teste novo precisa entrar na lista. Não bloquear esses ambientes no `robots.txt`: o Google deixaria de ler o `noindex`

## Temas

- Suporte a dark/light mode (`next-themes`)
- CSS variables para cores customizáveis por estabelecimento

## Variáveis de Ambiente

Validadas via Zod em `src/env.ts`:
- VITE_API_URL
- VITE_STRIPE_PUBLISHABLE_KEY
