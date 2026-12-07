# Parecer de Conformidade — Tarefa 1

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA3 — A raiz abre `/login` e as quatro rotas canônicas abrem diretamente | atendido | `apps/web/src/app/router/index.ts:19`, `apps/web/src/app/router/index.spec.ts:14` |
| CA3 — Links antigos preservam parâmetros e fragmentos, mantêm o token de confirmação e permitem retomar o checkout | atendido | `apps/web/src/app/router/index.ts:14`, `apps/web/src/app/router/index.spec.ts:34`, `apps/web/src/features/auth/VerifyEmailPage.spec.ts:23`, `apps/web/src/features/payments/CheckoutPage.spec.ts:624` |
| CA3 — E-mails de cadastro e reenvio usam `/verify-email` | atendido | `apps/api/src/modules/auth/auth.service.ts:236`, `apps/api/test/registration.e2e-spec.ts:180`, `apps/api/test/email-verification.e2e-spec.ts:376` |
| CA3 — A navegação direta aplica os requisitos de sessão e perfil | atendido | `apps/web/src/app/router/index.ts:42`, `apps/web/src/app/router/index.ts:66`, `apps/web/src/app/router/index.spec.ts:63` |
| CA1 e CA2 — Painel e estados | fora desta tarefa | `docs/manutencao-area-pos-login/plan.md:15` |

`npm run test -w apps/web` passou com 111 testes em 9 arquivos. O implementador registrou 64 testes de integração de cadastro e confirmação aprovados em banco isolado.

## Apontamentos
