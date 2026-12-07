# Parecer de Conformidade — Tarefa 2

**Veredito:** APONTAMENTOS

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA1 — Painel coerente com o login e com os protótipos em desktop e celular, com identificação da conta e ações por perfil | atendido | `apps/web/src/features/auth/PrivateAreaPage.vue:193`, `apps/web/src/features/auth/dashboard.css:154`, `apps/web/src/features/auth/dashboard.css:254`. Conferido nas capturas do Chrome a 1440 e 390 px. |
| CA2 — Carregamento, lista vazia, recuperação, expiração e nova tentativa de saída | atendido | `apps/web/src/features/auth/PrivateAreaPage.vue:280`, `apps/web/src/features/auth/PrivateAreaPage.vue:308`, `apps/web/src/features/auth/usePrivateSession.ts:28` |
| CA2 — Feedback das ações de revogar e remover sessões | não atendido | `apps/web/src/features/auth/PrivateAreaPage.vue:311`, `apps/web/src/features/auth/PrivateAreaPage.vue:333` |
| CA3 — Endereços | fora desta tarefa | `docs/manutencao-area-pos-login/plan.md:11` |

`npm run test -w apps/web` passou com 114 testes em 9 arquivos. `git diff --check` passou.

## Apontamentos

1. **Uma falha ao recarregar a lista oculta o sucesso confirmado de uma ação de sessão** — `apps/web/src/features/auth/PrivateAreaPage.vue:333`  
   Critério violado: CA2 exige feedback claro para as ações de sessão e cobre falhas de rede, conforme `docs/manutencao-area-pos-login/spec.md:18` e `docs/manutencao-area-pos-login/spec.md:27`.  
   Evidência: quando a API confirma a revogação ou remoção e a consulta seguinte retorna `503`, a interface mostra apenas o erro da lista. O aviso de sucesso fica dentro do ramo em que a lista carregou. Ao selecionar **Consultar novamente**, a revalidação limpa o aviso pendente, então a confirmação também não aparece após a recuperação.
