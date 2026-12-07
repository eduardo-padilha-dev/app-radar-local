# Parecer de Conformidade — Tarefa 7

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA3 — Abrir o checkout pela área privada, montar o Brick com a chave pública e enviar apenas token, bandeira e identificação | atendido | `apps/web/src/features/payments/CheckoutPage.spec.ts:123`, `apps/web/src/features/payments/card-payment-brick.ts:75` |
| CA4 — Bloquear envios concorrentes, reutilizar a chave no reenvio e impedir nova tentativa quando a consulta ainda não mostra o resultado do envio | atendido | `apps/web/src/features/payments/useCheckout.ts:114`, `:238`, `apps/web/src/features/payments/CheckoutPage.spec.ts:158`, `:214` |
| CA5 — Exibir a recusa confirmada da tentativa atual e permitir outra tentativa no mesmo pedido com uma chave própria | atendido | `apps/web/src/features/payments/useCheckout.ts:118`, `apps/web/src/features/payments/CheckoutPage.spec.ts:187`, `:214` |
| CA6 — Recuperar o pedido após recarga ou novo login, preservar a validade anterior enquanto o resultado está indefinido e bloquear outra tentativa quando a API retorna ausência de pagamento ou a recusa anterior | atendido | `apps/web/src/features/payments/useCheckout.ts:29`, `:114`, `apps/web/src/features/payments/CheckoutPage.spec.ts:214`, `:285` |
| CA8 — Exibir o pedido pago e a validade registrada | atendido | `apps/web/src/features/payments/CheckoutPage.vue:42`, `:52`, `apps/web/src/features/payments/CheckoutPage.spec.ts:187`, `:285` |

Os oito testes direcionados passaram com dublês da API e do Brick. Os testes parametrizados verificam a persistência da chave antes do POST, a ausência de dados sensíveis no armazenamento e o bloqueio do Brick quando a consulta ainda mostra o estado anterior.

## Apontamentos
