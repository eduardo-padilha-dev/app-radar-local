# Parecer de Conformidade — Tarefa 6

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA7 — Quando a sessão atual está inválida, um 401 ao revogar ou remover oculta a gestão e encaminha ao login. | atendido | `apps/web/src/features/auth/PrivateAreaPage.vue:142`, `apps/web/src/features/auth/PrivateAreaPage.spec.ts:179` |
| Apontamento aceito na rodada 2 — Um novo login válido na mesma conta é preservado quando o 401 da sessão anterior chega antes ou depois da confirmação. | atendido. Os dois cenários falharam antes da correção e passaram depois. | `apps/web/src/features/auth/usePrivateSession.ts:28`, `apps/web/src/features/auth/PrivateAreaPage.spec.ts:232` |
| Apontamento aceito na rodada 1 — Uma conta diferente e válida é preservada nas duas ordens de chegada. | atendido. Os dois cenários passaram na suíte de 69 testes do frontend. | `apps/web/src/features/auth/PrivateAreaPage.spec.ts:232` |

## Apontamentos
