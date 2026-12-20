# Push (notificações do navegador)

Web Push sem app e sem Firebase: dono, profissional e cliente ativam no
celular e recebem os avisos de agendamento mesmo com a página fechada.

## Endpoints

| Rota | Quem | O que faz |
|---|---|---|
| `GET /push/public-key` | todos | Chave pública VAPID para o `pushManager.subscribe` |
| `POST /push/subscribe` | dono e profissional | Guarda a inscrição do aparelho (`partner` ou `employee`) |
| `POST /public/:slug/push/subscribe` | cliente do link | Guarda a inscrição pelo celular; com `appointmentId`, já manda a confirmação |

## Regras

- `utils/web-push.ts` faz VAPID (ES256) e a criptografia aes128gcm com
  `node:crypto`. As chaves vêm de `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` ou
  são geradas na primeira vez e guardadas em `app_settings`.
- `utils/notify-new-appointment.ts` avisa o dono, o profissional escolhido e
  o cliente em todo agendamento novo pelo link (serviço ou pacote).
- Inscrição que o serviço de push responde 404/410 é apagada.
- No iPhone só funciona com o site salvo na tela de início (iOS 16.4+). O
  painel usa `/app.webmanifest`, e o link do cliente usa o manifesto da loja.
- O service worker é `apps/agendar-web/public/sw.js`.
