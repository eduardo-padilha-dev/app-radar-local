# Parecer de Conformidade — Tarefa 6

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA7 — Se a API recusar a revogação ou a remoção por sessão inválida, a interface oculta a gestão e encaminha ao login. | Atendido | `apps/web/src/features/auth/PrivateAreaPage.vue:141`, `apps/web/src/features/auth/usePrivateSession.ts:22` |
| O teste cobre as duas operações e verifica que o perfil e a lista somem após o 401. | Atendido. Os dois cenários falharam no RED na asserção de navegação e passaram após a correção. A suíte web passou com 65 testes. | `apps/web/src/features/auth/PrivateAreaPage.spec.ts:179`, `apps/web/src/features/auth/PrivateAreaPage.spec.ts:212`, `apps/web/src/features/auth/PrivateAreaPage.spec.ts:217` |

## Apontamentos
