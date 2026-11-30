# Parecer de Código — Tarefa 9

**Veredito:** APONTAMENTOS

## Apontamentos (bloqueiam)

1. **Uma recusa confirmada fica oculta se a consulta seguinte falhar.** `apps/web/src/features/payments/useCheckout.ts:225–232` e `apps/web/src/features/payments/CheckoutPage.vue:53–63`  
   **Regra violada.** A arquitetura §2.1, linhas 147–152, usa a resposta autenticada da cobrança como fundamento da mudança de status. A §4, linhas 277–278, atribui ao composable a representação dos estados da interface.  
   **Prejuízo concreto.** Quando o reenvio de uma tentativa `LOCAL` recebe `REJECTED` e o `GET` seguinte falha, o composable limpa os metadados do envio e mantém o estado anterior do pedido. A tela continua mostrando “Ainda não foi possível confirmar o envio” até uma consulta bem-sucedida, embora o servidor já tenha confirmado a recusa. A versão anterior à tarefa aplicava imediatamente o resultado do `POST`.

## Sugestões (não bloqueiam)

Nenhuma.

## Observações fora do escopo deste diff

Nenhuma.

Os testes da rodada cobrem a retomada da tentativa original após a disputa entre abas e a exibição da aprovação quando a consulta falha. `npm test` passou no banco isolado de revisão com 16 testes unitários da API, 186 E2E e 80 web. A combinação de `REJECTED` no `POST` e falha no `GET` foi identificada por inspeção do diff.
