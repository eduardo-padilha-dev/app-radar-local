# Parecer de Conformidade — Tarefa 1

**Veredito:** APONTAMENTOS

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA1 — Foco revalida em segundo plano, mantém os cartões e a lista visíveis e suspende as alterações de sessão | atendido | `apps/web/src/features/auth/PrivateAreaPage.spec.ts:44` |
| CA2 — A mesma conta reaproveita a lista. A abertura, a troca de conta, a consulta explícita e as alterações atualizam a lista. Dados e avisos pertencem à conta correspondente | atendido | `apps/web/src/features/auth/PrivateAreaPage.vue:94`, `apps/web/src/features/auth/PrivateAreaPage.vue:138`, `apps/web/src/features/auth/PrivateAreaPage.vue:164`, `apps/web/src/features/auth/PrivateAreaPage.vue:203` |
| CA3 — Falha temporária preserva a consulta e oferece nova tentativa. Um 401 invalida os dados privados e encaminha ao login | não atendido | `apps/web/src/features/auth/usePrivateSession.ts:43` |
| Preservação da caixa de sessões na área Conta | atendido | `apps/web/src/features/auth/PrivateAreaPage.vue:372` |

## Apontamentos

1. **Uma verificação invalidada pode voltar a exibir o perfil e fazer o painel ignorar o 401 da verificação atual** — `apps/web/src/features/auth/usePrivateSession.ts:43`  
   Critério violado: `docs/manutencao-sessao-em-segundo-plano/spec.md:19` exige ocultar imediatamente os dados privados ao receber 401. A linha 28 limita a aplicação de respostas à conta e à rota correspondentes.  
   Evidência: uma listagem pendente devolve 401 durante a primeira verificação por foco. O painel limpa o perfil e inicia a navegação ao login. Enquanto a navegação aguarda, outro foco ou o botão de nova tentativa inicia uma segunda verificação. A primeira resposta HTTP 200 é aceita porque ambas as verificações compartilham a condição `checking`. O perfil antigo volta a ficar visível, e a resposta HTTP 401 da segunda consulta é ignorada porque o estado já mudou para `verified`. Reproduzi essa ordem de respostas em memória com o composable real. A suíte web passou com 121 testes.
