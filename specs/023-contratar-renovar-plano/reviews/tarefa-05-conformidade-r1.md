# Parecer de Conformidade — Tarefa 5

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA7 — Webhook público valida a assinatura antes da consulta e da alteração de registros. Assinatura inválida retorna `401`, com zero chamadas ao gateway e pedido, tentativa e validade intactos. | atendido | `apps/api/src/modules/payments/payment-webhook.controller.ts:32`, `apps/api/src/modules/payments/payment-webhook.service.ts:23`, `apps/api/test/payment-webhook.e2e-spec.ts:187` |
| CA7 — Aviso válido aciona consulta autenticada pelo ID assinado. A resposta do gateway fundamenta as verificações de pedido, tentativa, valor, moeda e recebedor. As divergências preservam o banco. | atendido | `apps/api/src/integrations/mercado-pago/mercado-pago.service.ts:100`, `apps/api/src/modules/payments/payment-webhook.service.ts:30`, `apps/api/test/payment-webhook.e2e-spec.ts:200`, `apps/api/test/payment-webhook.e2e-spec.ts:229` |
| CA7 — Aviso anterior à resposta da cobrança associa o ID do gateway à tentativa pelos dados autenticados, mesmo com dados conflitantes no corpo do aviso. | atendido | `apps/api/test/payment-webhook.e2e-spec.ts:125`, `apps/api/test/payment-webhook.e2e-spec.ts:281` |
| CA8 e CA9 — Confirmação transacional do pedido e concessão única. | fora desta tarefa | `specs/023-contratar-renovar-plano/plan.md:39` |

Os 36 testes de webhook e checkout passaram no banco descartável, com dublê do gateway.

## Apontamentos
