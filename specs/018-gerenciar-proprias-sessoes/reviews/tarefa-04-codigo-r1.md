# Parecer de Código — Tarefa 4

**Veredito:** APONTAMENTOS

## Apontamentos (bloqueiam)

1. **Uma lista de outra conta apaga a recusa antes de o perfil confirmar a troca** — [PrivateAreaPage.vue](//wsl.localhost/Ubuntu/home/dudupadilha/projects/app-radar-local/apps/web/src/features/auth/PrivateAreaPage.vue:95)  
   **Regra violada.** A seção 4 de `docs/architecture.md` separa o estado da interface dos dados do servidor. O identificador da lista divergente deve acionar a confirmação do perfil. A linha também o usa para descartar o aviso de uma ação anterior.  
   **Prejuízo concreto.** Após o `503` e o `409`, **Tentar novamente** confirma a conta A. Se o cookie mudar para B durante a consulta da lista e voltar para A antes da revalidação automática, a gestão volta a mostrar a sessão ativa de A, mas perde o aviso de recusa. O perfil confirmou A nas duas consultas.

## Sugestões (não bloqueiam)

- A suíte direcionada passou com 23 testes no Node 24. Ao corrigir o apontamento, incluir um caso em que a lista divergente é seguida de nova confirmação da conta original.

## Observações fora do escopo deste diff

- Nenhuma.
