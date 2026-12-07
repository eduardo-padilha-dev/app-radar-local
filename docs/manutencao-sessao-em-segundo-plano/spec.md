---
status: aprovada
---

# Revalidar a sessão sem interromper o painel

## O problema

Quando a janela recupera o foco, o painel esconde os cartões durante a validação. Em seguida, recarrega a lista de sessões mesmo quando a API confirma a mesma conta.

## A história

Como usuário autenticado, quero retomar o uso do painel ao voltar à aba sem perder o contexto da tela, com encaminhamento ao login se a sessão tiver expirado.

## Critérios de aceite

- [ ] **CA1 — Retorno à aba.** Ao voltar ao painel com uma sessão previamente verificada, a validação acontece em segundo plano e mantém visíveis os cartões e a lista já exibida. Eventos de foco durante uma verificação pendente compartilham essa consulta. Operações que alteram sessões aguardam a confirmação da identidade.
- [ ] **CA2 — Atualização da lista.** Se a API confirma a mesma conta, o retorno à aba reaproveita a lista em memória. A lista carrega ao abrir o painel ou confirmar outra conta e é atualizada por ação explícita do usuário e após uma revogação ou remoção. Outra conta recebe apenas os próprios dados e avisos.
- [ ] **CA3 — Falha e expiração.** Se a API retorna 401, os dados privados deixam de ser exibidos imediatamente e o usuário é encaminhado ao login. Uma falha temporária mantém os dados da última conta verificada em modo de consulta e oferece nova tentativa. Saída e troca de conta descartam o estado associado à conta anterior.

## Fora de escopo

- Redesenho da área Conta e mudança de navegação da gestão de sessões.
- Mudanças no contrato da API e no plano do Render.

## Abandono no meio

Uma consulta pendente pode terminar depois de logout, troca de conta ou navegação. O painel aplica resultados apenas à conta e à rota correspondentes. A recuperação de falhas e expiração é coberta pelo CA3.

## Assume que

O backend continua verificando a sessão em cada operação autenticada.

## Dúvidas em aberto

| # | Dúvida | Quem responde |
| --- | --- | --- |
