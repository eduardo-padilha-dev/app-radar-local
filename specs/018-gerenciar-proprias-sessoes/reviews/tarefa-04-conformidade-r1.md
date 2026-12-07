# Parecer de Conformidade — Tarefa 4

**Veredito:** APONTAMENTOS

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA4 — A interface comunica a recusa, atualiza a lista e mantém a sessão ativa visível. | atendido | `apps/web/src/features/auth/PrivateAreaPage.spec.ts:184` |
| CA4a — A interface preserva a recusa até confirmar a conta, exibe o aviso para a mesma conta e descarta o aviso se confirmar outra. | não atendido | `apps/web/src/features/auth/PrivateAreaPage.vue:95` |

## Apontamentos

1. **Uma listagem de outra conta apaga o aviso antes da confirmação do perfil** — `apps/web/src/features/auth/PrivateAreaPage.vue:95`  
   Critério violado: `specs/018-gerenciar-proprias-sessoes/spec.md:28` exige preservar a recusa até confirmar a conta e mostrar o aviso com a lista atualizada se a nova tentativa confirmar a mesma conta.  
   Evidência: após o 503 e o 409, **Tentar novamente** confirma o perfil A. Se outra aba trocar a conta antes da listagem, a lista de B dispara uma nova verificação do perfil, mas a linha 95 já apagou a recusa. Se essa verificação e a listagem seguinte retornarem A, a sessão ativa volta à tela sem o aviso. Os 23 testes direcionados passaram. Os casos de CA4a sempre simulam uma lista da conta que o perfil acabou de confirmar (`apps/web/src/features/auth/PrivateAreaPage.spec.ts:254`).
