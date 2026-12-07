# Parecer de Conformidade — Tarefa 7

**Veredito:** APONTAMENTOS

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA3 — Abrir o checkout pela área privada, montar o Brick com a chave pública da API e enviar apenas token, bandeira e identificação | atendido | `apps/web/src/features/payments/CheckoutPage.spec.ts:123`, `apps/web/src/features/payments/card-payment-brick.ts:75` |
| CA4 — Bloquear envio concorrente e conservar a tentativa e a chave enquanto o resultado estiver desconhecido | não atendido | `apps/web/src/features/payments/useCheckout.ts:24`, `:39`, `:209`, `:215`, `:233` |
| CA5 — Exibir a recusa confirmada e permitir nova tentativa no mesmo pedido com uma chave própria | atendido | `apps/web/src/features/payments/CheckoutPage.spec.ts:187` |
| CA6 — Retomar o mesmo pedido após recarga ou novo login e preservar o estado sem confirmação | não atendido | `apps/web/src/features/payments/useCheckout.ts:24`, `:229`, `:233`, `apps/web/src/features/payments/CheckoutPage.spec.ts:210` |
| CA8 — Exibir o pedido pago e a validade registrada | atendido | `apps/web/src/features/payments/CheckoutPage.vue:42`, `:52`, `apps/web/src/features/payments/CheckoutPage.spec.ts:198` |

Os seis testes direcionados de checkout e do cliente HTTP passaram com dublês da API e do Brick.

## Apontamentos

1. **Recarregar a página após perder a resposta pode liberar outro envio enquanto o primeiro segue sem confirmação** — `apps/web/src/features/payments/useCheckout.ts:24`  
   Critério violado: CA4 e CA6, que exigem preservar a mesma tentativa enquanto o resultado estiver desconhecido e retomar o pedido sem abrir outra tentativa (`specs/023-contratar-renovar-plano/spec.md:22` e `:24`).  
   Evidência: o checkout guarda apenas o ID do pedido. A chave da tentativa e a marca de resposta desconhecida ficam em memória e se perdem quando a página é desmontada (`useCheckout.ts:209`, `:233`). Se a primeira solicitação ainda estiver em trânsito e a consulta após recarregar retornar `latestPayment: null`, a interface monta novamente o Brick (`:39–48`) e gera uma chave nova no próximo envio (`:215–221`). Se a consulta ainda mostrar a recusa anterior, também volta a oferecer nova tentativa. O teste de resposta perdida mantém a página aberta (`CheckoutPage.spec.ts:158`), e o teste de recarga já faz a API devolver `PENDING` (`:210–219`). Nenhum cobre a retomada enquanto a tentativa anterior ainda está ausente da consulta.
