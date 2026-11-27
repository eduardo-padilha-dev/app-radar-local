# Parecer de Conformidade — Tarefa 1

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA1 — Listar as sessões próprias com situação, validade e indicação da sessão atual, sem expor JWT nem cookie | atendido | `apps/api/test/auth-session.e2e-spec.ts:199`, `apps/web/src/features/auth/PrivateAreaPage.spec.ts:16` |
| CA5 — Excluir da lista as sessões de outras contas, inclusive para administradores | atendido | `apps/api/src/modules/auth/auth-session.service.ts:108`, `apps/api/test/auth-session.e2e-spec.ts:199` |
| CA7 — Recusar a consulta à API sem sessão válida | atendido | `apps/api/src/modules/auth/auth-session.guard.ts:50`, `apps/api/test/auth-session.e2e-spec.ts:278` |
| CA7 — Encaminhar ao login ao receber 401 na interface de gestão | fora desta tarefa | `specs/018-gerenciar-proprias-sessoes/plan.md:40` |

## Apontamentos
