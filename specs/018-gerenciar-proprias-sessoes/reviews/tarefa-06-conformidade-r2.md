# Parecer de Conformidade — Tarefa 6

**Veredito:** APONTAMENTOS

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA7 — Um 401 ao revogar ou remover com a sessão atual inválida oculta a gestão e encaminha ao login. | atendido | `apps/web/src/features/auth/PrivateAreaPage.spec.ts:179` |
| Apontamento aceito na rodada 1 — Preservar a conta B nas duas ordens de chegada do 401 da conta A e da confirmação de B. | atendido. Os dois casos passaram na suíte de 67 testes. | `apps/web/src/features/auth/PrivateAreaPage.spec.ts:227` |
| CA7 — A exigência de novo login corresponde à invalidez da sessão atual. | não atendido quando a revalidação confirma uma nova sessão válida da mesma conta. | `apps/web/src/features/auth/usePrivateSession.ts:53` |

## Apontamentos

1. **Um 401 de uma sessão anterior ainda pode interromper uma nova sessão válida da mesma conta** — `apps/web/src/features/auth/usePrivateSession.ts:53`  
   Critério violado: CA7 condiciona a exigência de entrar novamente à ausência de uma sessão válida.  
   Evidência: uma remoção começa com a sessão S1 da conta A. Outra aba entra novamente na conta A, criando a sessão S2. Ao recuperar o foco, `GET /auth/session` confirma S2. Se o 401 de S1 chegar primeiro, o composable guarda o ID de A e, quando a confirmação bem-sucedida de S2 chega, chama `requireLogin()` porque ambas as sessões pertencem à mesma conta. Os testes de troca usam contas com IDs diferentes e não exercitam esse ramo.
