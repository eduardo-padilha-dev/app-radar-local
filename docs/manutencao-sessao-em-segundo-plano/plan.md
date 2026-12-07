# Plano de manutenção — revalidação da sessão

## Decisões técnicas

- Separar o estado da verificação em andamento do último perfil verificado. Manter o fluxo de proteção de rota e a autorização do backend.
- Vincular a lista de sessões e as confirmações à conta. Distinguir revalidação por foco de atualização explícita da lista.

## Tarefas

- [ ] **Tarefa 1 — Revalidar a sessão sem interromper o painel**
  - Cobre CA1, CA2 e CA3.
  - Teste primeiro: simular foco repetido, resposta pendente, mesma conta, conta diferente, erro transitório, expiração e nova tentativa. Conferir que o painel permanece visível durante a verificação e que a consulta da lista só é feita nos momentos previstos.
  - Arquivos previstos: composable de sessão, painel autenticado e testes da área privada.
  - Validação final: executar a suíte web, lint, checagem de tipos e build. Repetir o cenário no navegador com rede controlada.

## Critérios sem tarefa
