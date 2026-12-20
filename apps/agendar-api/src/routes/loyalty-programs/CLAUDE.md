# Loyalty Programs (Fidelidade)

Sistema de programas de fidelidade por estabelecimento.

## Modelo

```
LoyaltyProgram (Programa)
├── name: Nome do programa
├── serviceRewardId: Serviço que é a recompensa (ex: "Manicure grátis")
├── requiredPoints: Pontos necessários para resgatar
├── active: Status do programa
└── rules: LoyaltyPointRules[] (quais serviços geram quantos pontos)

CustomerLoyaltyPoints (Saldo)
├── customerId: Cliente
├── loyaltyProgramId: Programa
└── points: Saldo atual de pontos
```

## Regras de Negócio

### Configuração do Programa:
1. Estabelecimento define o serviço de recompensa (ex: "Escova grátis")
2. Define quantos pontos são necessários (ex: 100 pontos)
3. Define regras: quais serviços geram quantos pontos

### Exemplo de Programa:
```
Programa: "Fidelidade Bronze"
- Recompensa: Escova (serviceRewardId)
- Pontos necessários: 50

Regras:
- Corte: 10 pontos
- Coloração: 20 pontos
- Manicure: 5 pontos
```

### Acúmulo de Pontos:
- Ao completar agendamento com pagamento normal
- Sistema busca regra do serviço em `loyaltyPointRules`
- Adiciona pontos ao saldo do cliente

### Resgate de Pontos (brinde):
- Ao completar agendamento com `paymentType === "loyalty"`
- Só vale se o serviço é o `serviceRewardId` de um programa ativo em que o
  cliente tem pontos >= `requiredPoints` (`findLoyaltyReward`); senão 400
- O valor é forçado para 0 e o sistema deduz `requiredPoints` desse programa
- A comanda e o check-in já sugerem o brinde quando ele existe

### Link público:
- `GET /public/:slug/loyalty-programs?phone=` devolve ids, regras por serviço
  e `customerPoints` (null quando o celular não é cliente)
- O link mostra o selo e o cartão de carimbos em cada serviço e, no resumo
  do agendamento, avisa do brinde com o valor zerado

## Validações

- Programa pertence ao establishment via header
- Pelo menos 1 regra de pontos ao criar programa
- Pontos mínimo de 1 por regra
