# Plano de manutenção — área pós-login e rotas web

## Decisões técnicas

- Usar os estilos e tokens do login como referência para o painel.
- Reaproveitar a lógica de sessão e checkout. Os redirecionamentos levam às rotas canônicas, que aplicam os guardas existentes.

## Tarefas

- [ ] **Tarefa 1 — Padronizar a navegação web**
  - Cobre CA3.
  - Teste primeiro: exigir URLs canônicas, redirecionamentos com parâmetros e fragmentos, retomada do checkout e novo link de confirmação.
  - Arquivos previstos: roteador, serviço de autenticação que gera o link de confirmação e testes associados.
- [ ] **Tarefa 2 — Refinar a tela pós-login**
  - Cobre CA1 e CA2.
  - Teste primeiro: verificar estrutura, ações por perfil e feedback em carregamento, lista vazia, erro e expiração.
  - Arquivos previstos: painel, estilos e testes associados. Conferir no navegador em desktop e celular.

## Critérios sem tarefa
