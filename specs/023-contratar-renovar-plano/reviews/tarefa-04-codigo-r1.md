# Parecer de Código — Tarefa 4

**Veredito:** APONTAMENTOS

## Apontamentos (bloqueiam)

1. **Uma falha antes da entrega ao gateway impede o pagamento do pedido** — `apps/api/src/modules/payments/checkout.service.ts:145`  
   Regra violada: `docs/architecture.md` §2.1, ID11/ID12/ID18, exige tratar e testar erro e idempotência na integração. O caso afeta a recuperação prevista no CA4.  
   Prejuízo concreto: a tentativa é gravada como `PENDING` antes da chamada externa. Se o processo cair nesse intervalo ou a conexão falhar antes de o Mercado Pago receber a requisição, nenhum pagamento remoto existirá para confirmar por webhook. Repetir o mesmo envio apenas devolve o registro pendente. Uma chave diferente recebe `409` e reiniciar o checkout retoma o mesmo pedido aberto. A conta fica sem um caminho para concluir a compra.

## Sugestões (não bloqueiam)

- Exercitar a concorrência antes da gravação da primeira tentativa, com dois envios simultâneos e chaves de cliente diferentes. O teste atual dispara as repetições depois que o primeiro envio já entrou no dublê do gateway. Ele verifica o comportamento durante a chamada externa, mas não detectaria uma regressão na trava que protege a criação da tentativa.

## Observações fora do escopo deste diff

- Nenhuma.

Os 18 testes de `checkout.e2e-spec.ts` passaram no banco isolado com o dublê do Mercado Pago.
