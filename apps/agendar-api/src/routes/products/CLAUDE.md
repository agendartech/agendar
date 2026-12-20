# Produtos

Produtos que o salão vende no balcão (pomada, shampoo...), lançados na comanda
do cliente.

## Endpoints

| Rota | Quem | O que faz |
|---|---|---|
| `GET /products` | dono | Lista com preço de venda, custo e estoque |
| `GET /products/for-sale` | dono e profissional | Só ativos, sem custo (para a comanda) |
| `GET /products/:id` | dono | Detalhe |
| `POST /products` | dono | Cadastra |
| `PUT /products/:id` | dono | Edita, inclusive o estoque |
| `DELETE /products/:id` | dono | Apaga; o histórico de vendas fica |

Preço e custo trafegam em centavos (`"3500"`) e ficam em reais no banco, como
em `services`.

## Regras de Negócio

- A venda acontece no fechamento da comanda
  (`POST /partner/appointments/close-tab`), que baixa o estoque na mesma
  transação e recusa se não houver unidades suficientes.
- `product_sales` guarda nome, preço e custo do momento da venda, então editar
  ou apagar o produto não muda o histórico.
- Produto inativo não aparece em `for-sale` e não pode ser vendido.
- `product_sales.sale_date` é o dia da comanda; os relatórios filtram por ele
  (`GET /establishments/product-sales`).
- Foto opcional em `products.image` (URL do Firebase Storage, enviada pelo painel), devolvida também em `for-sale` para a comanda.
