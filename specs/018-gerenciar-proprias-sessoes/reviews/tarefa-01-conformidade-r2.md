# Parecer de Conformidade — Tarefa 1

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA1 — Listar sessões próprias com situação, validade e indicação da sessão atual conforme o cookie utilizado, sem expor JWT ou cookie. O teste HTTP verifica os campos e a cardinalidade independentemente da ordem. | atendido | `apps/api/test/auth-session.e2e-spec.ts:229`, `apps/web/src/features/auth/PrivateAreaPage.vue:99`, `apps/web/src/features/auth/PrivateAreaPage.spec.ts:44` |
| CA1a — Ocultar a lista de B enquanto o perfil de B está sendo confirmado e exibi-la com o perfil correspondente após a confirmação. O teste verifica as duas etapas sem exigir um número de chamadas. | atendido | `apps/web/src/features/auth/PrivateAreaPage.vue:68`, `apps/web/src/features/auth/PrivateAreaPage.spec.ts:100` |
| CA5 — Excluir sessões de outras contas da listagem, inclusive para administradores, e devolver o `accountId` da conta autenticada pelo cookie. | atendido | `apps/api/src/modules/auth/auth-session.service.ts:108`, `apps/api/test/auth-session.e2e-spec.ts:253` |
| CA7 — Recusar a listagem sem sessão com `401` e encaminhar ao login quando a consulta recebe `401`. | atendido | `apps/api/test/auth-session.e2e-spec.ts:292`, `apps/web/src/features/auth/PrivateAreaPage.spec.ts:78` |
| CA2, CA3, CA4, CA6 e demais aspectos de CA5 e CA7. | fora desta tarefa | `specs/018-gerenciar-proprias-sessoes/spec.md:25` |

Passaram os 35 testes HTTP com PostgreSQL e os 16 testes Vue da área privada.

## Apontamentos
