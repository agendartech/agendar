# Partner (conta do dono)

Cadastro com código por e-mail, login único de dono e profissional, troca de
senha e exclusão da conta.

## Limite de tentativas

`utils/login-attempts.ts` vale em `POST /login`, `POST /admin/login` e
`POST /register` (código de 6 números). Em 15 minutos: 10 erros da mesma
conexão na mesma conta, ou 50 somando todas, e a API responde 429. A contagem
fica em memória (zera ao reiniciar) e acertar a senha zera a da conexão.
