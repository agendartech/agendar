# Mobile - Agendar

App das lojas (Play Store e App Store) para gestão do estabelecimento. Mostra o painel da web (`/app`) em um WebView: telas novas são feitas em `apps/agendar-web`, não aqui.

## Comandos

```bash
bun run start    # Expo start
bun run android  # Run no Android
bun run ios      # Run no iOS
```

## Stack

- **Framework**: React Native 0.81 + Expo 54
- **Router**: Expo Router (file-based)
- **Painel**: `react-native-webview`
- **Styling**: NativeWind (Tailwind para RN)
- **Push Notifications**: React Native Firebase
- **Storage**: Secure Store

## O que é nativo

- `src/app/login.tsx` e `register.tsx`: entrada na conta. O cadastro abre o site e não aparece no iPhone (App Store 3.1.1)
- `src/app/index.tsx`: logado, escolhe entre painel, "Nenhum plano ativo" e "Sem conexão"
- `src/components/panel.tsx`: o painel. Botão voltar do Android, teclado, avisos tocados (abrem a agenda), links externos (WhatsApp, link da loja) fora do app
- `src/components/delete-account-dialog.tsx`: exclusão de conta, aberta pelo menu do painel

## Conversa com a web (`src/lib/panel-bridge.ts`)

- O login vai para a web nos cookies `token` e `role`, gravados antes de a página carregar, só no endereço do Agendar
- A web reconhece o app pelo user agent (`AgendarApp/1`) e manda mensagens: `login-needed`, `sign-out`, `delete-account`, `theme`, `copy`, `print`, `share-file`. A lista é a mesma de `apps/agendar-web/src/lib/store-app.ts`: mudar nos dois
- **Não remover mensagens nem mudar o formato**: quem não atualizou o app continua mandando e recebendo as antigas
- Só o endereço do Agendar e a autorização do Mercado Pago abrem dentro do app. Planos, checkout e site voltam para o painel: as lojas não permitem compra externa

## Autenticação

- `useSession()` retorna `{ session, role, status, signIn, signOut, checkSession }`
- `checkSession()` confere em `GET /partner` ou `GET /employee/me`. Só sai da conta com 401, 403 ou 404; sem internet mostra "Sem conexão"
- `status`: `checking`, `ready`, `no-plan`, `offline`

## Push Notifications

Token FCM enviado para `PUT /fcm/register` ao abrir o app logado. No iPhone, a permissão é pedida nessa hora.

## Publicação

A web precisa estar publicada **antes** desta versão do app: sem o `store-app.ts` no ar, os planos aparecem no app e "Sair" não funciona.
