# Parecer de Código — Tarefa 6

**Veredito:** APONTAMENTOS

## Apontamentos (bloqueiam)

1. **Um 401 de uma sessão anterior pode expulsar uma nova sessão válida da mesma conta** — `apps/web/src/features/auth/usePrivateSession.ts:53`  
   Regra violada — as seções 2.1 e 5.2 de `docs/architecture.md` distinguem a conta da sessão. Cada login cria uma sessão com identificador próprio e a API verifica a validade dessa sessão a cada requisição.  
   Prejuízo concreto — com uma mutação pendente da sessão antiga, o usuário pode entrar novamente na mesma conta em outra aba. Ao voltar, `getSession()` pode confirmar a nova sessão enquanto o 401 da mutação antiga ainda está em trânsito. Se o 401 chegar durante a confirmação, o composable compara apenas o ID da conta e chama `requireLogin()` mesmo após a API confirmar a nova sessão. Se o 401 chegar depois, `requireLoginForAccount()` faz a mesma comparação e também redireciona. Os testes com contas de IDs diferentes passam nas duas ordens e não exercitam esse caso.

## Sugestões (não bloqueiam)

## Observações fora do escopo deste diff
