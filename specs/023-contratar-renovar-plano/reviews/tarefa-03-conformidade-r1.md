# Parecer de Conformidade — Tarefa 3

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA1 — Cobrar o valor persistido. Campo de valor enviado pelo cliente recebe `400` sem criar tentativa ou chamar o gateway. | atendido | `apps/api/src/modules/payments/checkout.service.ts:109`, `apps/api/test/checkout.e2e-spec.ts:331`, `apps/api/test/checkout.e2e-spec.ts:393` |
| CA2 — Restringir a cobrança ao desenvolvedor dono do pedido. O teste confirma `401` sem sessão e `404` idêntico ao de pedido inexistente para outra conta, sem tentativa nem chamada ao gateway. | atendido | `apps/api/src/modules/payments/checkout.controller.ts:127`, `apps/api/src/modules/payments/checkout.service.ts:101`, `apps/api/test/checkout.e2e-spec.ts:408`, `apps/api/test/checkout.e2e-spec.ts:423` |
| CA3 — Persistir a tentativa antes da cobrança e enviar token, bandeira, documento, e-mail da conta, valor do pedido e uma parcela. Usar os IDs do pedido e da tentativa como referência externa e chave de idempotência, respectivamente, e persistir o ID retornado pelo gateway. | atendido | `apps/api/src/modules/payments/checkout.service.ts:109`, `apps/api/src/modules/payments/checkout.service.ts:131`, `apps/api/src/integrations/mercado-pago/mercado-pago.service.ts:32`, `apps/api/test/checkout.e2e-spec.ts:331` |
| CA3 — Fornecer a chave pública e o e-mail do pagador na API autenticada e limitar a integração ao par de credenciais `TEST-`. | atendido | `apps/api/src/config/environment.ts:30`, `apps/api/src/modules/payments/checkout.controller.ts:104`, `apps/api/test/checkout.e2e-spec.ts:312`, `apps/api/test/checkout.e2e-spec.ts:443` |
| CA3 — Renderizar o Card Payment Brick na interface. | fora desta tarefa | `specs/023-contratar-renovar-plano/plan.md:44` |
| CA4 a CA10 — Repetição, recusa, abandono, webhook, concessão, confirmação e demonstração em sandbox. | fora desta tarefa | `specs/023-contratar-renovar-plano/plan.md:19`, `specs/023-contratar-renovar-plano/plan.md:29` |
| Execução da suíte de checkout | 14 de 14 testes passaram | `apps/api/test/checkout.e2e-spec.ts:59` — PostgreSQL isolado e dublê de `fetch`, sem chamadas externas. |

## Apontamentos
