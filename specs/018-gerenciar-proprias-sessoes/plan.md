# Plano — Issue #18

## Decisões técnicas

- Reusar AuthModule, AuthSessionService, AuthSessionGuard e a relação 1:N entre User e AuthSession. O login da US03 continua criando as sessões. A consulta individual e o logout preservam os contratos atuais.
- O guard passa a disponibilizar internamente o ID da sessão atual, obtido do JWT validado. A API usa a conta autenticada como proprietária e mantém o perfil público como está.
- GET /auth/sessions retorna 200 com data contendo id, expiresAt, status e isCurrent para cada sessão própria. Revogação tem precedência sobre vencimento na situação exibida. Ordenar por vencimento decrescente e desempatar por ID.
- PATCH /auth/sessions/:id/revoke retorna 204 ao revogar outra sessão própria ativa ou repetir uma revogação já aplicada. Retorna 409 para a sessão atual ou para uma sessão vencida sem revogação.
- DELETE /auth/sessions/:id retorna 204 para sessão própria revogada ou vencida e 409 para sessão própria ativa. Consulta e mutações por ID retornam o mesmo 404 para sessão inexistente ou alheia. As rotas por ID validam UUID (400) e o guard exige sessão válida (401).
- Nas mutações, validar a origem web como no login e logout. Aplicar propriedade e estado no filtro da escrita Prisma, usando o mesmo instante de referência durante a operação. Se nada for alterado, classificar o resultado por meio de uma consulta restrita ao proprietário autenticado.
- Na área privada Vue, mostrar a listagem e as ações para os dois perfis. Reusar o cliente HTTP com cookie, o fluxo de entrada após 401 e os estados de erro existentes. Documentar no Swagger todas as rotas novas, com cookie e status de sucesso e erro.

## Tarefas

- [ ] **Tarefa 1 — Listar as próprias sessões**
  - Cobre: CA1, listagem de CA5 e 401 de consulta de CA7.
  - Teste primeiro: fazer dois logins com cookies diferentes no PostgreSQL de testes. Conferir estados, prazos e inversão da sessão atual ao alternar cookies. Incluir sessões próprias revogada e vencida, sessão alheia ausente da lista, resposta sem JWT e 401 sem cookie. Na área privada, testar a lista renderizada. O RED inicial é a ausência da rota e da lista.
  - Arquivos previstos: apps/api/test/auth-session.e2e-spec.ts, apps/api/src/modules/auth/{auth.controller.ts,auth-session.guard.ts,auth-session.service.ts,dto/managed-session.dto.ts}, apps/web/src/features/auth/{PrivateAreaPage.vue,PrivateAreaPage.spec.ts,session.service.ts}.

- [ ] **Tarefa 2 — Revogar outra sessão ativa**
  - Cobre: CA2, revogação de CA5 e CA7.
  - Teste primeiro: com A, revogar B da mesma conta. Exigir 204, B revogada na lista, B recebendo 401 e A ainda válida. Testar tentativa sobre a própria sessão atual e sobre sessão vencida, 404 idêntico para alheia e inexistente mesmo como administrador, 401 sem cookie e 403 com origem recusada. No Vue, conferir a ação disponível e a lista atualizada. O RED inicial é a ausência da revogação remota.
  - Arquivos previstos: apps/api/test/auth-session.e2e-spec.ts, apps/api/src/modules/auth/{auth.controller.ts,auth-session.service.ts}, apps/web/src/features/auth/{PrivateAreaPage.vue,PrivateAreaPage.spec.ts,session.service.ts}, apps/web/src/shared/http/client.ts.

- [ ] **Tarefa 3 — Remover uma sessão encerrada**
  - Cobre: CA3, recusa na API de CA4, remoção de CA5 e CA7.
  - Teste primeiro: remover separadamente uma sessão revogada e uma vencida. Exigir 204, exclusão no banco, ausência na lista e preservação da conta e das demais sessões. Testar 409 para a sessão atual e outra sessão ativa, com ambas ainda válidas. Exigir 404 idêntico para alheia e inexistente mesmo como administrador, 401 sem cookie e 403 com origem recusada. No Vue, testar a remoção de uma linha encerrada. O RED inicial é a ausência da rota e da ação de remover.
  - Arquivos previstos: apps/api/test/auth-session.e2e-spec.ts, apps/api/src/modules/auth/{auth.controller.ts,auth-session.service.ts}, apps/web/src/features/auth/{PrivateAreaPage.vue,PrivateAreaPage.spec.ts,session.service.ts}, apps/web/src/shared/http/client.ts.

- [ ] **Tarefa 4 — Mostrar a recusa de remoção**
  - Cobre: CA4 na interface.
  - Teste primeiro: simular uma lista desatualizada que oferece remoção e uma resposta 409. A tela deve comunicar a recusa e atualizar a lista, sem remover a sessão localmente por engano. O RED inicial é a ausência de tratamento para esse conflito.
  - Arquivos previstos: apps/web/src/features/auth/{PrivateAreaPage.vue,PrivateAreaPage.spec.ts}.

- [ ] **Tarefa 5 — Recuperar o resultado após perda da resposta**
  - Cobre: CA6.
  - Teste primeiro: simular que a API aplicou a mutação e a resposta se perdeu. A tela deve permitir recarregar a lista e verificar o resultado antes de tentar novamente. Testar ainda a repetição HTTP de uma revogação (204, preserva a data original) e de uma exclusão (404 genérico, preserva as demais sessões). O RED inicial é a ausência de recuperação na tela, mesmo que os testes HTTP de regressão já passem.
  - Arquivos previstos: apps/api/test/auth-session.e2e-spec.ts, apps/api/src/modules/auth/auth-session.service.ts, apps/web/src/features/auth/{PrivateAreaPage.vue,PrivateAreaPage.spec.ts}.

- [ ] **Tarefa 6 — Pedir login quando a sessão expirar**
  - Cobre: CA7 na interface.
  - Teste primeiro: entrar com sessão válida e simular 401 nas três operações de gestão. A lista privada deve sumir e o usuário deve ser encaminhado ao login pelo fluxo existente. O RED inicial é a ausência do tratamento de sessão inválida nessas operações.
  - Arquivos previstos: apps/web/src/features/auth/{PrivateAreaPage.vue,PrivateAreaPage.spec.ts,usePrivateSession.ts}.

## Critérios sem tarefa
