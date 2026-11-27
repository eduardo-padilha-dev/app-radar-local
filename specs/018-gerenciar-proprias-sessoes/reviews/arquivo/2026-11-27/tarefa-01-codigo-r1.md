# Parecer de Código — Tarefa 1

**Veredito:** APONTAMENTOS

## Apontamentos (bloqueiam)

1. **A lista pode exibir dados da conta anterior após a troca de conta em outra aba** — `apps/web/src/features/auth/PrivateAreaPage.vue:28`  
   A arquitetura em `docs/architecture.md`, §6, determina que a área aberta revalide a sessão ao recuperar o foco. A lista é carregada na montagem e permanece em memória quando essa revalidação atualiza o perfil. Se outra aba passar da conta A para a conta B, a aba original pode mostrar o perfil de B junto à lista de A. A revalidação precisa invalidar os dados da conta anterior e carregar a lista para a sessão verificada.

2. **O HTTP 401 da listagem não aciona o fluxo de reentrada** — `apps/web/src/features/auth/PrivateAreaPage.vue:23`  
   A arquitetura em `docs/architecture.md`, §6, estabelece que a área privada encaminhe ao login ao receber HTTP 401. Se a sessão expirar ou for revogada entre a verificação do perfil e a consulta da lista, a página mantém o perfil e oferece apenas repetir a consulta, que continuará retornando 401 enquanto o usuário não entrar novamente.

## Sugestões (não bloqueiam)

- Em `apps/api/test/auth-session.e2e-spec.ts:240`, conferir a quantidade e os campos das sessões por ID. A comparação do array inteiro fixa uma ordenação que a tarefa não exige, inclusive o desempate por UUID entre sessões com o mesmo vencimento.

## Observações fora do escopo deste diff

- Nenhuma.

**Verificação executada.** Passaram os 35 testes de API com PostgreSQL e os 13 testes web das suítes indicadas.
