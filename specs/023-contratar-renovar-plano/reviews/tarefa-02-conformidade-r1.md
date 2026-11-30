# Parecer de Conformidade — Tarefa 2

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA2 — Consulta restrita ao desenvolvedor dono do pedido, com `401` sem sessão válida e recusa de outra conta sem revelar o pedido | atendido | `apps/api/src/modules/payments/checkout.controller.ts:70`, `apps/api/src/modules/payments/checkout.service.ts:45`, `apps/api/test/checkout.e2e-spec.ts:189`, `apps/api/test/checkout.e2e-spec.ts:199`, `apps/api/test/checkout.e2e-spec.ts:210`, `apps/api/test/checkout.e2e-spec.ts:224` |
| CA6 — Preservação do pedido e da validade registrada, com recuperação do mesmo ID após novo login | atendido | `apps/api/test/checkout.e2e-spec.ts:224` |

## Apontamentos
