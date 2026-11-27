---
issue: 18
status: aprovada
---

# US11 — Gerenciar próprias sessões

## O problema

Quem entra no Radar Local em mais de um dispositivo pode deixar a conta conectada
em um aparelho ao qual perdeu acesso. Hoje, sair da conta encerra a sessão do
dispositivo atual. O usuário precisa conseguir consultar as próprias sessões,
encerrar outra conexão ativa e retirar da lista sessões que já terminaram.

## A história

**Como** usuário cadastrado, **eu quero** consultar minhas sessões, revogar outra
sessão ativa e remover minhas sessões encerradas **para que** eu possa controlar
onde minha conta está conectada.

## Critérios de aceite

- [ ] **CA1 — Dado** que entrei em dois dispositivos, **quando** abrir a gestão de sessões, **então** verei as duas sessões da minha conta, a situação de cada uma (ativa, revogada ou vencida), o prazo de validade e a indicação de qual estou usando. A lista não expõe o JWT nem o valor do cookie.
- [ ] **CA1a — Dado** que a área privada confirmou o perfil da conta A e outra aba trocou a sessão para a conta B antes da consulta das sessões, **quando** a lista de B chegar, **então** ela nunca será exibida sob o perfil de A. A página oculta os dados da gestão enquanto confirma a conta atual e só volta a exibir a lista quando ela e o perfil correspondem à mesma conta autenticada.
- [ ] **CA2 — Dado** outra sessão ativa da minha conta, **quando** revogá-la a partir da gestão de sessões, **então** ela aparecerá como revogada e terá o acesso às funções privadas recusado. A sessão atual continuará válida. Para encerrá-la, uso o logout da US03.
- [ ] **CA3 — Dado** uma sessão própria revogada ou uma sessão própria vencida, **quando** removê-la, **então** o registro da sessão será excluído e desaparecerá da lista. Minha conta e as outras sessões serão preservadas.
- [ ] **CA4 — Dado** uma sessão própria ainda ativa, inclusive a atual, **quando** tentar removê-la, **então** a remoção será recusada, o registro permanecerá na lista e a sessão continuará válida.
- [ ] **CA4a — Dado** que solicitei a remoção de uma sessão e voltei à aba enquanto a solicitação estava pendente, **quando** a verificação do perfil falhar temporariamente e a remoção for recusada porque a sessão ainda está ativa, **então** a interface deve preservar a recusa e manter os dados da gestão ocultos até confirmar a conta. Se **Tentar novamente** confirmar a mesma conta, a tela deve exibir o aviso de recusa e mostrar a sessão na lista atualizada. Se confirmar outra conta, deve descartar o aviso anterior.
- [ ] **CA5 — Dado** uma sessão de outra conta, **quando** tentar consultá-la, revogá-la ou removê-la, **então** receberei a mesma resposta de uma sessão inexistente, mesmo se eu for administrador. A sessão de outra conta não aparecerá na minha lista e não será alterada.
- [ ] **CA6 — Dado** que perdi a conexão após pedir a revogação ou a remoção, **quando** voltar com uma sessão válida, **então** poderei consultar a lista para saber se a ação surtiu efeito. Se o pedido anterior foi aplicado, repeti-lo não reativa uma sessão revogada nem afeta outro registro.
- [ ] **CA7 — Dado** que estou sem sessão válida, **quando** tentar acessar a gestão, **então** a API recusará a consulta ou alteração e eu precisarei entrar novamente.

## Fora de escopo

- Gestão de sessões de outras contas.
- Revogação em massa e limpeza automática de sessões.
- Identificação de aparelho por nome, IP, localização ou navegador. A distinção
  exigida é entre a sessão atual e as demais.
- Mudanças no prazo, na criação ou no logout de sessões da US03.

## Abandono no meio

Se a aba fechar ou a rede cair durante uma alteração, a resposta pode ser perdida
mesmo após o servidor concluir a operação. Ao voltar, a lista mostra se a sessão
foi revogada ou removida. É seguro repetir a ação se o resultado ainda não estiver
claro. Se a sessão atual tiver expirado, será preciso entrar novamente antes de
consultar o resultado.

## Assume que

| Premissa | Issue que fecha |
| --- | --- |

## Depende de

- [#4 — Entrar e sair da conta](https://github.com/eduardo-padilha-dev/app-radar-local/issues/4), já integrada à `main`. A US03 fornece a sessão atual e cria um registro de sessão associado à conta a cada login bem-sucedido.

## Dúvidas em aberto

| # | Dúvida | Quem responde |
| --- | --- | --- |
