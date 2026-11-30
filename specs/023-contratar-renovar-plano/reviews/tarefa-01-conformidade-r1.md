# Parecer de Conformidade — Tarefa 1

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA1 — O início do checkout exige sessão de desenvolvedor e registra R$ 9,90 em BRL como Decimal. O teste envia `0.01 USD` e confirma o valor definido pelo servidor no PostgreSQL e na resposta. | atendido | `apps/api/src/modules/payments/checkout.controller.ts:37`, `apps/api/prisma/schema.prisma:69`, `apps/api/test/checkout.e2e-spec.ts:95` e `:166` |
| CA1 — Inícios repetidos retomam o pedido em aberto da mesma conta. O teste confirma o mesmo ID nas respostas concorrentes e um único registro no PostgreSQL, que também impede uma segunda inserção direta. | atendido | `apps/api/src/modules/payments/checkout.service.ts:16`, `apps/api/prisma/migrations/20261130151100_create_orders/migration.sql:21`, `apps/api/test/checkout.e2e-spec.ts:121` |
| CA1 — Uma renovação após o pagamento abre outro pedido. O teste confirma um novo ID e a preservação integral do pedido pago. | atendido | `apps/api/src/modules/payments/checkout.service.ts:21`, `apps/api/test/checkout.e2e-spec.ts:141` |
| Os quatro testes de checkout passaram no PostgreSQL isolado. | atendido | `apps/api/test/checkout.e2e-spec.ts:95` |

## Apontamentos
