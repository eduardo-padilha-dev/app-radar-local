# Parecer de Conformidade — Tarefa 9

**Veredito:** APONTAMENTOS

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA4 — Reenviar a mesma tentativa após perder a resposta, preservando sua chave | não atendido | `apps/web/src/features/payments/useCheckout.ts:42`, `apps/api/test/checkout.e2e-spec.ts:760` |
| CA6 — Retomar o mesmo pedido e exibir a situação, preservando a validade | atendido | `apps/web/src/features/payments/CheckoutPage.spec.ts:256`, `apps/web/src/features/payments/CheckoutPage.spec.ts:316` |
| CA1–CA3, CA5, CA7–CA10 | fora desta tarefa | `specs/023-contratar-renovar-plano/plan.md:55` |

## Apontamentos

1. **Duas abas podem impedir o reenvio da tentativa pendente após recarregar.** — `apps/web/src/features/payments/useCheckout.ts:42`  
   Critério violado: O CA4 exige reutilizar a tentativa e sua chave de idempotência quando a resposta do envio é perdida (`specs/023-contratar-renovar-plano/spec.md:22`).  
   Evidência: A primeira aba grava a chave A e o POST deixa uma tentativa `LOCAL` no servidor, com resposta perdida. A segunda aba, que havia consultado o pedido antes desse POST, grava a chave B no mesmo campo do `localStorage`. O servidor responde `409` porque A ainda está pendente, e a segunda aba remove B. Ao recarregar a primeira aba, a consulta devolve a chave A e o estado `LOCAL`, mas `canRecover` exige uma chave salva no navegador e o formulário comum bloqueia tentativas pendentes. O pedido continua consultável, porém a interface fica sem opção de reenviar A. A suíte com dublês passou os 280 testes. O teste web de conflito usa uma tentativa recusada e não cobre a perda do identificador de uma tentativa pendente (`apps/web/src/features/payments/CheckoutPage.spec.ts:294`).
