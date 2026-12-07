# Parecer de Conformidade — Tarefa 1

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA1 — Listar as próprias sessões com situação, prazo e indicação da sessão atual, sem expor JWT ou cookie. A indicação acompanha o cookie utilizado. | atendido | `apps/api/test/auth-session.e2e-spec.ts:193`, `apps/web/src/features/auth/PrivateAreaPage.spec.ts:44` |
| CA1a — Ocultar a lista de B enquanto o perfil de B está pendente de confirmação. A listagem só reaparece quando o perfil e a lista correspondem à mesma conta. | atendido | `apps/web/src/features/auth/PrivateAreaPage.vue:68`, `apps/web/src/features/auth/PrivateAreaPage.spec.ts:100` |
| CA5 — Excluir da listagem as sessões de outras contas, inclusive para administrador. A resposta identifica a conta autenticada pelo cookie. | atendido | `apps/api/src/modules/auth/auth-session.service.ts:113`, `apps/api/test/auth-session.e2e-spec.ts:246`, `apps/api/test/auth-session.e2e-spec.ts:280` |
| CA7 — Responder com `401` à listagem sem sessão e encaminhar ao login quando a consulta recebe `401`. | atendido | `apps/api/test/auth-session.e2e-spec.ts:293`, `apps/web/src/features/auth/PrivateAreaPage.spec.ts:78` |
| CA2, CA3, CA4, CA6 e demais aspectos de CA5 e CA7 | fora desta tarefa | `specs/018-gerenciar-proprias-sessoes/spec.md:25` |

Os 35 testes E2E passaram no PostgreSQL de testes. Os 16 testes da área privada passaram no Vue.

## Apontamentos
