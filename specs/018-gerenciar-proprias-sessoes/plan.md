# Plano — Issue #18

## Decisões técnicas

- Reusar AuthModule, AuthSessionService, AuthSessionGuard e a relação 1:N entre User e AuthSession. O login da US03 continua criando as sessões. A consulta individual e o logout preservam os contratos atuais.
- O guard passa a disponibilizar internamente o ID da sessão atual, obtido do JWT validado. A API usa a conta autenticada como proprietária e mantém o perfil público como está.
- GET /auth/sessions retorna 200 com data contendo accountId e sessions. O accountId é o identificador da conta autenticada pelo servidor na mesma requisição que filtra a lista. Cada sessão expõe id, expiresAt, status e isCurrent. Revogação tem precedência sobre vencimento na situação exibida. Ordenar por vencimento decrescente e desempatar por ID.
- PATCH /auth/sessions/:id/revoke retorna 204 ao revogar outra sessão própria ativa ou repetir uma revogação já aplicada. Retorna 409 para a sessão atual ou para uma sessão vencida sem revogação.
- DELETE /auth/sessions/:id retorna 204 para sessão própria revogada ou vencida e 409 para sessão própria ativa. Consulta e mutações por ID retornam o mesmo 404 para sessão inexistente ou alheia. As rotas por ID validam UUID (400) e o guard exige sessão válida (401).
- Nas mutações, validar a origem web como no login e logout. Aplicar propriedade e estado no filtro da escrita Prisma, usando o mesmo instante de referência durante a operação. Se nada for alterado, classificar o resultado por meio de uma consulta restrita ao proprietário autenticado.
- Na área privada Vue, mostrar a listagem e as ações para os dois perfis. Só renderizar a lista se o accountId da resposta corresponder ao perfil exibido. Se divergirem, ocultar os dados de gestão, confirmar novamente a conta e recarregar a lista. Se houver nova divergência na tentativa, manter a lista oculta e oferecer nova consulta. Descartar respostas de consultas invalidadas e reutilizar o fluxo de entrada após 401. Documentar no Swagger todas as rotas novas, com cookie e status de sucesso e erro.

## Tarefas

- [x] **Tarefa 1 — Listar as próprias sessões**
  - Cobre: CA1, CA1a, listagem de CA5 e 401 da listagem de CA7.
  - Teste primeiro: fazer dois logins com cookies diferentes no PostgreSQL de testes. Conferir estados, prazos e inversão da sessão atual ao alternar cookies. Incluir sessões próprias revogada e vencida, sessão alheia ausente da lista, resposta sem JWT e 401 sem cookie. Verificar que o accountId da resposta pertence à conta autenticada pelo cookie e corresponde à lista devolvida. No Vue, testar a lista renderizada e o retorno ao login quando a listagem dá 401. Para o RED do CA1a, controlar as respostas de GET /auth/session e GET /auth/sessions. Entregar o perfil de A, trocar para B entre as duas chamadas, devolver a lista de B e segurar a confirmação do perfil de B. Verificar que a lista de B fica oculta enquanto o perfil ainda é de A. Liberar a confirmação e verificar que a página só mostra perfil e lista de B após confirmar que pertencem à mesma conta. O RED inicial é a ausência da rota e da lista. No comportamento das rodadas anteriores, o cenário do CA1a fica vermelho porque a tela aceita a lista de B com o perfil de A.
  - Arquivos previstos: apps/api/test/auth-session.e2e-spec.ts, apps/api/src/modules/auth/{auth.controller.ts,auth-session.guard.ts,auth-session.service.ts,dto/managed-session.dto.ts}, apps/web/src/features/auth/{PrivateAreaPage.vue,PrivateAreaPage.spec.ts,session.service.ts}.

- [x] **Tarefa 2 — Revogar outra sessão ativa**
  - Cobre: CA2, revogação de CA5 e CA7.
  - Teste primeiro: com A, revogar B da mesma conta. Exigir 204, B revogada na lista, B recebendo 401 e A ainda válida. Testar tentativa sobre a própria sessão atual e sobre sessão vencida, 404 idêntico para alheia e inexistente mesmo como administrador, 401 sem cookie e 403 com origem recusada. No Vue, conferir a ação disponível e a lista atualizada. O RED inicial é a ausência da revogação remota.
  - Arquivos previstos: apps/api/test/auth-session.e2e-spec.ts, apps/api/src/modules/auth/{auth.controller.ts,auth-session.service.ts}, apps/web/src/features/auth/{PrivateAreaPage.vue,PrivateAreaPage.spec.ts,session.service.ts}, apps/web/src/shared/http/client.ts.

- [x] **Tarefa 3 — Remover uma sessão encerrada**
  - Cobre: CA3, recusa na API de CA4, remoção de CA5 e CA7.
  - Teste primeiro: remover separadamente uma sessão revogada e uma vencida. Exigir 204, exclusão no banco, ausência na lista e preservação da conta e das demais sessões. Testar 409 para a sessão atual e outra sessão ativa, com ambas ainda válidas. Exigir 404 idêntico para alheia e inexistente mesmo como administrador, 401 sem cookie e 403 com origem recusada. No Vue, testar a remoção de uma linha encerrada. O RED inicial é a ausência da rota e da ação de remover.
  - Arquivos previstos: apps/api/test/auth-session.e2e-spec.ts, apps/api/src/modules/auth/{auth.controller.ts,auth-session.service.ts}, apps/web/src/features/auth/{PrivateAreaPage.vue,PrivateAreaPage.spec.ts,session.service.ts}, apps/web/src/shared/http/client.ts.

- [ ] **Tarefa 4 — Mostrar a recusa de remoção**
  - Cobre: CA4 na interface e CA4a.
  - Teste primeiro: simular uma lista desatualizada que oferece remoção e uma resposta 409. A tela deve comunicar a recusa, atualizar a lista e manter a sessão ativa. Para CA4a, disparar o retorno do foco com DELETE pendente e fazer a consulta do perfil retornar 503. Controlar as respostas em dois cenários, com o 409 chegando antes e depois do 503. Conferir que a gestão fica oculta durante a falha, que Tentar novamente confirma a mesma conta e que o aviso reaparece com a sessão ativa na lista atualizada. Cobrir também a nova tentativa que confirma outra conta e descarta o aviso anterior. O RED deve evidenciar a falta de tratamento do conflito na base e a perda da recusa no comportamento do ciclo anterior.
  - Arquivos previstos: apps/web/src/features/auth/{PrivateAreaPage.vue,PrivateAreaPage.spec.ts}.

- [ ] **Tarefa 5 — Recuperar o resultado após perda da resposta**
  - Cobre: CA6.
  - Teste primeiro: simular que a API aplicou a mutação e a resposta se perdeu. A tela deve permitir recarregar a lista e verificar o resultado antes de tentar novamente. Testar ainda a repetição HTTP de uma revogação (204, preserva a data original) e de uma exclusão (404 genérico, preserva as demais sessões). O RED inicial é a ausência de recuperação na tela, mesmo que os testes HTTP de regressão já passem.
  - Arquivos previstos: apps/api/test/auth-session.e2e-spec.ts, apps/api/src/modules/auth/auth-session.service.ts, apps/web/src/features/auth/{PrivateAreaPage.vue,PrivateAreaPage.spec.ts}.

- [ ] **Tarefa 6 — Pedir login quando a sessão expirar**
  - Cobre: CA7 na interface, nas ações de revogar e remover.
  - Teste primeiro: entrar com sessão válida e simular 401 ao revogar e ao remover. A lista privada deve sumir e o usuário deve ser encaminhado ao login pelo fluxo existente. O RED inicial é a ausência do tratamento de sessão inválida nessas operações.
  - Arquivos previstos: apps/web/src/features/auth/{PrivateAreaPage.vue,PrivateAreaPage.spec.ts,usePrivateSession.ts}.

## Critérios sem tarefa
