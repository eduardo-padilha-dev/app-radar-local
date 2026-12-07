# Parecer de Código — Tarefa 1

**Veredito:** APONTAMENTOS

## Apontamentos (bloqueiam)

1. **A troca de conta ainda pode combinar o perfil de uma conta com a lista de outra** — `apps/web/src/features/auth/PrivateAreaPage.vue:27`  
   A revalidação ao recuperar o foco, prevista em `docs/architecture.md`, §6, precisa manter a área privada coerente com a sessão verificada. Se `GET /auth/session` sai com o cookie da conta A e outra aba conclui o login na conta B antes do envio de `GET /auth/sessions`, a tela recebe o perfil de A e a lista de B. O identificador local descarta respostas de consultas anteriores, mas aceita essa lista porque ela pertence à consulta mais recente. A tela pode exibir as sessões de B sob o nome de A até a próxima revalidação. Os testes novos cobrem a troca que já aparece na resposta do perfil e o descarte de respostas antigas. Falta cobrir a troca de cookie entre as duas requisições.

## Sugestões (não bloqueiam)

- Reusar em `usePrivateSession.ts` a transição para reentrada acionada por HTTP 401. A listagem hoje altera o estado de autenticação e navega diretamente pela página, o que cria um segundo ponto para manter esse fluxo.

## Observações fora do escopo deste diff

- Nenhuma.

**Verificação executada.** Passaram os 35 testes da API com PostgreSQL e os 17 testes da área privada. O teste de HTTP 401 da listagem confirmou a navegação para o login.
