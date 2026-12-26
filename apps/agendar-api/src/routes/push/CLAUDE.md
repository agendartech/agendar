# Push (notificações do navegador)

Web Push sem app e sem Firebase: dono, profissional e cliente ativam no
celular e recebem os avisos de agendamento mesmo com a página fechada.

## Endpoints

| Rota | Quem | O que faz |
|---|---|---|
| `GET /push/public-key` | todos | Chave pública VAPID para o `pushManager.subscribe` |
| `POST /push/subscribe` | dono e profissional | Guarda a inscrição do aparelho (`partner` ou `employee`) |
| `POST /public/:slug/push/subscribe` | cliente do link | Guarda a inscrição pelo celular; com `appointmentId`, já manda a confirmação |
| `PUT /fcm/register` | dono e profissional logados no app | Guarda o celular (Firebase) de quem está logado; o `userId` do corpo é ignorado |

## Regras

- `utils/web-push.ts` faz VAPID (ES256) e a criptografia aes128gcm com
  `node:crypto`. As chaves vêm de `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` ou
  são geradas na primeira vez e guardadas em `app_settings`.
- `utils/notify-new-appointment.ts` avisa o dono, o profissional escolhido e
  o cliente em todo agendamento novo pelo link (serviço ou pacote).
- Só aceita endereço dos serviços de push dos navegadores (`isPushServiceUrl`).
- Inscrição que o serviço de push responde 404/410 é apagada.
- No iPhone só funciona com o site salvo na tela de início (iOS 16.4+). O
  painel usa `/public/:slug/painel.webmanifest`, e o link do cliente usa o manifesto da loja.
- O service worker é `apps/agendar-web/public/sw.js`.

## Lembrete 1 hora antes

`src/jobs/appointment-reminders.ts` roda a cada minuto (ligado no boot em
`server.ts`). Pega agendamentos `scheduled` que começam na próxima 1 hora,
com `reminder_sent_at` nulo e feitos com mais de 70 min de antecedência, marca
`reminder_sent_at` no mesmo UPDATE (nunca lembra duas vezes) e envia Web Push
ao cliente e ao profissional, mais WhatsApp ao cliente se a Z-API estiver
configurada e a loja não desligou o lembrete. Horário exibido em America/Sao_Paulo.

## Pedido de permissão do cliente

No link público, o toque em "Confirmar" já pede a permissão de avisos
(`askPushPermissionOnConfirm`); a tela de sucesso inscreve o aparelho sozinha
se a pessoa permitiu. O botão "Receber avisos no celular" fica só para quem
recusou ou ignorou.
