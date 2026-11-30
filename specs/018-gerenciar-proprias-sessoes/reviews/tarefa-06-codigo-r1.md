# Parecer de Código — Tarefa 6

**Veredito:** APONTAMENTOS

## Apontamentos (bloqueiam)

1. **O 401 de uma mutação anterior pode invalidar a verificação de outra conta em andamento** — `apps/web/src/features/auth/PrivateAreaPage.vue:143`  
   Regra violada — a seção 4 de `docs/architecture.md` separa o estado da interface dos dados do servidor. A resposta da mutação pertence à operação iniciada sob a conta anterior, enquanto a consulta de perfil em andamento verifica a sessão atual.  
   Prejuízo concreto — se uma mutação iniciada pela conta A retorna 401 enquanto `GET /auth/session` está confirmando a conta B após uma troca de sessão em outra aba, `current.status` ainda é `"checking"` e o 401 chama `requireLogin()`. O composable muda para `"signed-out"` e descarta a confirmação de B mesmo que ela retorne com sucesso. Com a ordem inversa, a condição reconhece B e ignora o mesmo 401. Assim, dois resultados idênticos podem deixar uma sessão válida aberta ou encaminhá-la ao login conforme a ordem de chegada.

## Sugestões (não bloqueiam)

- Os dois novos casos comprovam o redirecionamento normal. Um cenário com respostas controladas para a mutação e a revalidação confirmaria o comportamento com a troca de conta nos dois ordenamentos.

## Observações fora do escopo deste diff
