# Parecer de Conformidade — Tarefa 9

**Veredito:** APONTAMENTOS

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA4 — Reenviar a mesma tentativa com a chave original após perder a resposta | não atendido | `apps/web/src/features/payments/useCheckout.ts:25`, `:71`, `:258` |
| CA6 — Retomar o mesmo pedido e exibir sua situação, preservando a validade enquanto não há confirmação | atendido | `apps/web/src/features/payments/CheckoutPage.spec.ts:264`, `:427` |
| CA1–CA3, CA5 e CA7–CA10 | fora desta tarefa | `specs/023-contratar-renovar-plano/plan.md:55` |

A suíte passou com 282 testes. Os testes específicos da rodada confirmaram a recuperação da chave quando a API já registrou a tentativa `LOCAL` e a exibição da aprovação quando o `POST` retorna `APPROVED` e o `GET` seguinte falha. `apps/web/src/features/payments/CheckoutPage.spec.ts:229`, `:334`

## Apontamentos

1. **Duas abas podem trocar a chave do reenvio quando os POSTs falham antes de chegar à API.** — `apps/web/src/features/payments/useCheckout.ts:71`  
   Critério violado: o CA4 exige reutilizar a tentativa e sua chave de idempotência após perder a resposta. O plano inclui perda de conexão antes de o `POST` chegar à API. `specs/023-contratar-renovar-plano/spec.md:22`, `specs/023-contratar-renovar-plano/plan.md:56`  
   Evidência: duas abas carregam o mesmo pedido antes de qualquer envio. A primeira grava a chave A e seu `POST` falha antes de chegar à API. A segunda grava B na mesma entrada do `localStorage` e seu `POST` também falha antes de chegar à API. Ao recarregar a primeira aba, o checkout lê B. O servidor ainda não tem uma tentativa que permita recuperar A, então o reenvio usa B. O teste de falha antes da API usa uma aba, e o teste com duas abas pressupõe uma tentativa já registrada. `apps/web/src/features/payments/useCheckout.ts:25`, `:258`, `apps/web/src/features/payments/CheckoutPage.spec.ts:264`, `:334`
