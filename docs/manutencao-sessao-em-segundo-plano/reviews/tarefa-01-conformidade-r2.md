# Parecer de Conformidade — Tarefa 1

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA1 — A verificação por foco mantém os cartões e a lista visíveis, compartilha a consulta pendente e bloqueia alterações de sessão | atendido | `apps/web/src/features/auth/PrivateAreaPage.spec.ts:44` |
| CA2 — A mesma conta reaproveita a lista. A troca de conta, a consulta explícita, a revogação e a remoção atualizam os dados conforme previsto | atendido | `apps/web/src/features/auth/PrivateAreaPage.vue:94`, `apps/web/src/features/auth/PrivateAreaPage.vue:138`, `apps/web/src/features/auth/PrivateAreaPage.vue:164`, `apps/web/src/features/auth/PrivateAreaPage.vue:203` |
| CA3 — O 401 oculta os dados, invalida a consulta anterior e encaminha ao login. Uma navegação abortada permite nova tentativa, e uma falha temporária preserva a consulta | atendido | `apps/web/src/features/auth/usePrivateSession.ts:27`, `apps/web/src/features/auth/PrivateAreaPage.spec.ts:132`, `apps/web/src/features/auth/PrivateAreaPage.spec.ts:188`, `apps/web/src/features/auth/PrivateAreaPage.spec.ts:1428` |

A suíte web passou com 124 testes, incluindo os três novos casos de regressão da expiração.

## Apontamentos
