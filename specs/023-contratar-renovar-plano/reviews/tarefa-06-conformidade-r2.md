# Parecer de Conformidade — Tarefa 6

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA6 — confirmação sem sessão | atendido | `apps/api/test/payment-webhook.e2e-spec.ts:281` verifica que o pedido pendente preserva a validade, que o webhook confirma sem sessão e que a consulta após o login retorna a nova validade. |
| CA8 — confirmação e concessão na mesma transação | atendido | `apps/api/src/modules/payments/payment-result.service.ts:26` grava pagamento, pedido e validade na mesma transação. `apps/api/test/checkout.e2e-spec.ts:429` cobre primeira contratação e plano vencido, e `:534` verifica o rollback quando falha a atualização da validade. `apps/api/test/payment-webhook.e2e-spec.ts:281` cobre a extensão do plano ativo. |
| CA8 — aprovação da cobrança após substituição da reserva, apontamento da rodada 1 | atendido | `apps/api/src/modules/payments/payment-result.service.ts:57` permite registrar a aprovação após a troca da reserva, com a associação conferida em `:68`. `apps/api/test/checkout.e2e-spec.ts:833` força a troca e verifica que a primeira resposta confirma o pedido antes de liberar o reenvio, que mantém o estado gravado e a mesma validade. |
| CA9 — concessão única por pedido e registro único por ID do gateway | atendido | `apps/api/prisma/schema.prisma:106` impõe a unicidade do ID por provedor. `apps/api/src/modules/payments/payment-result.service.ts:60` preserva a aprovação e `:112` condiciona a concessão à primeira confirmação do pedido. `apps/api/test/payment-webhook.e2e-spec.ts:219` verifica a duplicidade do ID e `:336` cobre a concorrência, os avisos repetidos e antigos e a aprovação de outra tentativa. |
| CA6 e CA8 — retomada e apresentação na interface | fora desta tarefa | `specs/023-contratar-renovar-plano/plan.md:44` |
| CA10 — validação em sandbox e no CI | fora desta tarefa | `specs/023-contratar-renovar-plano/plan.md:49` |

O `prisma migrate deploy` confirmou que o banco isolado estava atualizado. Os 47 testes E2E passaram com o Mercado Pago simulado, sendo 29 de checkout e 18 de webhook.

## Apontamentos
