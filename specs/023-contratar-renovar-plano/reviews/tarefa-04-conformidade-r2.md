# Parecer de Conformidade — Tarefa 4

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA4 — Reutilizar a tentativa e a chave em reenvios, mantendo uma única tentativa ativa e a validade intacta enquanto o resultado for desconhecido | atendido | `apps/api/src/modules/payments/checkout.service.ts:150`, `apps/api/src/modules/payments/checkout.service.ts:195`, `apps/api/src/integrations/mercado-pago/mercado-pago.service.ts:44`, `apps/api/test/checkout.e2e-spec.ts:400`, `apps/api/test/checkout.e2e-spec.ts:524`, `apps/api/test/checkout.e2e-spec.ts:560` |
| CA5 — Expor a recusa sem conceder dias, devolver o resultado para reenvios antigos e usar registro e chave próprios em uma nova tentativa deliberada | atendido | `apps/api/src/modules/payments/checkout.service.ts:75`, `apps/api/src/modules/payments/checkout.service.ts:121`, `apps/api/src/modules/payments/checkout.service.ts:205`, `apps/api/test/checkout.e2e-spec.ts:640` |

As migrações foram aplicadas no banco descartável da revisão. Os 20 testes de `checkout.e2e-spec.ts` passaram com o dublê do Mercado Pago.

## Apontamentos
