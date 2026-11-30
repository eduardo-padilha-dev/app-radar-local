# Parecer de Código — Tarefa 9

**Veredito:** APONTAMENTOS

## Apontamentos (bloqueiam)

1. **Um envio pendente pode ficar sem opção de retomada quando duas abas enviam o pagamento.** — `apps/web/src/features/payments/useCheckout.ts:42`, `:71` e `:230`  
   **Regra violada:** `docs/architecture.md:442–447` prevê a retomada da tentativa reservada após falha de comunicação, com a mesma chave de idempotência.  
   **Prejuízo concreto:** A aba A registra uma tentativa no servidor. A aba B sobrescreve os metadados locais de A, recebe `409` porque A está pendente e remove a chave que acabou de gravar. Se o envio de A ao gateway falhar e a página for recarregada, a API devolve o identificador de A no estado `LOCAL`, mas o composable exige os metadados apagados para exibir o formulário. O usuário fica restrito a consultar o pedido.

2. **Uma aprovação confirmada pode reaparecer como recusa anterior se a consulta falhar.** — `apps/web/src/features/payments/useCheckout.ts:202` e `:221`, `apps/web/src/features/payments/CheckoutPage.vue:59`  
   **Regra violada:** `docs/architecture.md:150–152` estabelece a resposta autenticada da cobrança como fundamento da mudança de status. A seção 4 atribui ao composable a representação dos dados do servidor e dos estados da interface.  
   **Prejuízo concreto:** Depois de uma recusa, uma nova tentativa pode receber `APPROVED` no `POST` e encontrar uma falha transitória no `GET` seguinte. O composable descarta o resultado do `POST` e mantém a tentativa anterior na tela. O usuário vê “Pagamento recusado” junto do erro de consulta, embora o servidor já tenha confirmado a aprovação.

## Sugestões (não bloqueiam)

- Exercitar a disputa em duas instâncias do checkout. O teste em `apps/web/src/features/payments/CheckoutPage.spec.ts:294` insere diretamente os metadados da outra aba e cobre apenas a limpeza após o conflito.

## Observações fora do escopo deste diff

Nenhuma.

`npm test` passou com banco isolado e dublês dos provedores. Foram 16 testes unitários da API, 186 testes E2E e 78 testes web.
