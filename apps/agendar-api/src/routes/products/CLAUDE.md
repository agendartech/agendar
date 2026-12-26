# Produtos

Produtos que o salão vende no balcão (pomada, shampoo...), lançados na comanda
do cliente.

## Endpoints

| Rota | Quem | O que faz |
|---|---|---|
| `GET /products` | dono | Lista com preço de venda, custo e estoque |
| `GET /products/for-sale` | dono e "vender_produtos" | Só ativos, sem custo (para a comanda) |
| `GET /products/:id` | dono | Detalhe |
| `POST /products` | dono | Cadastra |
| `PUT /products/:id` | dono | Edita, inclusive o estoque |
| `DELETE /products/:id` | dono | Apaga; o histórico de vendas fica |
| `GET /products/sales/customers?search=` | dono e "vender_produtos" | Busca enxuta de cliente (nome, celular) |
| `POST /products/sales` | dono e "vender_produtos" | Venda no balcão: `paid:false` lança na comanda, `paid:true` recebe na hora |
| `GET /products/sales/open?customerId=` | dono e "vender_produtos" | Itens lançados na comanda e ainda não pagos |
| `DELETE /products/sales/:id` | dono e "vender_produtos" | Tira item não pago da comanda e devolve o que saiu do estoque |
| `POST /products/sales/pay` | dono e "vender_produtos" | Recebe no balcão tudo que está em aberto do cliente |
| `GET /public/:slug/products` | link público | Produtos ativos com estoque, para o cliente |
| `GET /public/:slug/products/tab?phone=` | link público | Itens em aberto na comanda do cliente |
| `POST /public/:slug/products/tab` | link público | Cliente lança produtos na própria comanda (nome + celular; cria o cliente se não existir) |

As rotas do dono também valem para o profissional com a permissão "produtos"
(cadastro e estoque). Além de "vender_produtos": agenda e caixa leem
`sales/open`, caixa usa `DELETE /products/sales/:id` e `sales/pay`, e
assinaturas usa `sales/customers`. Produto novo em `close-tab` exige
"vender_produtos" (403).

Preço e custo trafegam em centavos (`"3500"`) e ficam em reais no banco, como
em `services`.

## Regras de Negócio

- Só com `establishments.products_enabled` ("Venda de produtos" em Minha loja;
  padrão desligado; a migração 0029 ligou para quem já tinha produto).
  Desligado, os atalhos somem do painel, `for-sale` e o link vêm vazios e o
  cliente não lança produto. Cadastro, estoque e itens já lançados na comanda
  continuam, e esses itens ainda podem ser pagos.
- A venda acontece no fechamento da comanda
  (`POST /partner/appointments/close-tab`) ou na tela "Vender produto"
  (`POST /products/sales`). As duas usam `sellProducts` (`sell-products.ts`),
  que baixa o estoque na mesma transação e recusa se não houver unidades.
- `product_sales.paid = false` é item lançado na comanda e ainda não pago: o
  estoque já baixou (menos no que veio do link público), mas não conta em relatórios nem no gasto do cliente.
  Fechar a comanda na agenda paga esses itens junto, com a forma de pagamento
  dos produtos; cliente sem agendamento paga em `POST /products/sales/pay`.
- `product_sales` guarda nome, preço e custo do momento da venda, então editar
  ou apagar o produto não muda o histórico.
- Produto inativo não aparece em `for-sale` e não pode ser vendido.
- `product_sales.sale_date` é o dia da comanda; os relatórios filtram por ele
  (`GET /establishments/product-sales`).
- Foto opcional em `products.image` (URL do Firebase Storage, enviada pelo painel), devolvida também em `for-sale` para a comanda.
- No link público (`public.ts`) o cliente lança os produtos como `paid=false`,
  sem profissional (`employee_id` null); o salão recebe na comanda ou no caixa.
  A rota não tem login, então o lançamento só confere o estoque
  (`stock_taken = false`): a baixa acontece em `payOpenSales`, quando o salão
  recebe. Limite de 30 itens em aberto por cliente.
