# Parecer de Código — Tarefa 2

**Veredito:** APONTAMENTOS

## Apontamentos que bloqueiam

1. **A falha ao recarregar a lista oculta o sucesso de uma ação.** Se a API confirma a revogação ou remoção e a consulta seguinte a `/auth/sessions` retorna 503, o painel exibe apenas a falha da consulta. Ao tentar consultar novamente, a revalidação apaga a confirmação. A arquitetura §4 orienta a representar os estados de sucesso e erro. A confirmação da ação e o resultado da atualização da lista precisam aparecer de forma independente. [PrivateAreaPage.vue](</home/ddzin-dev/projects/app-radar-local/apps/web/src/features/auth/PrivateAreaPage.vue:308>)

## Sugestões que não bloqueiam

- Devolver o foco ao botão de menu quando a opção **Conta** fechar a navegação no celular. O link acionado fica oculto junto com o menu.
- Manter a região de status montada para que as mensagens de carregamento e conclusão possam ser anunciadas por leitores de tela.

## Verificações

- `npm run test -w apps/web` passou com 114 de 114 testes.
- `git diff --check` passou.
- A verificação em Chrome a 1440 e 390 px foi realizada pelo fluxo principal. Nenhum arquivo foi alterado durante a revisão.
