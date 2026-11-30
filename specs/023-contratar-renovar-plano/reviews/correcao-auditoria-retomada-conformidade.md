**Veredito: APROVADO** no escopo da correção da #23. Sem apontamentos.

Quando a consulta por ID retorna um pedido pago e apenas o `GET /checkout/orders/latest` falha, o checkout mantém o status e a validade após revalidar a sessão. A tela oferece **Consultar novamente** e a nova consulta não gera `POST`. Os testes também confirmam que um `401` ou uma troca de conta impede a exibição dos dados.

Se a indisponibilidade também impedir a revalidação da sessão, o checkout aguarda uma nova consulta para exibir o pedido.

A suíte completa passou com **297 testes**. Nenhum arquivo foi alterado.
