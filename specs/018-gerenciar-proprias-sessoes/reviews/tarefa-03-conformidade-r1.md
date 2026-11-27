# Parecer de Conformidade — Tarefa 3

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA1, CA1a e CA2 | fora desta tarefa | `specs/018-gerenciar-proprias-sessoes/plan.md:16`, `specs/018-gerenciar-proprias-sessoes/plan.md:21` |
| CA3 — Sessões próprias revogadas e vencidas são excluídas e somem da lista. A conta e as demais sessões são preservadas. | atendido | `apps/api/test/auth-session.e2e-spec.ts:427`, `apps/web/src/features/auth/PrivateAreaPage.spec.ts:127` |
| CA4 — A API responde 409 ao tentar remover a sessão atual ou outra sessão ativa. Ambas continuam listadas e válidas. | atendido | `apps/api/test/auth-session.e2e-spec.ts:480` |
| CA5 — A remoção de sessão alheia devolve o mesmo 404 de uma sessão inexistente para ambos os papéis e preserva o registro alheio. | atendido | `apps/api/test/auth-session.e2e-spec.ts:514` |
| CA6 — Recuperação após perda da resposta | fora desta tarefa | `specs/018-gerenciar-proprias-sessoes/plan.md:36` |
| CA7 — A API recusa a remoção sem sessão válida com 401. O teste do plano também confirma 403 para origem recusada. | atendido | `apps/api/test/auth-session.e2e-spec.ts:537`, `apps/api/test/auth-session.e2e-spec.ts:550` |

Passaram os 46 testes e2e de sessões da API e os 18 testes Vue da área privada.

## Apontamentos
