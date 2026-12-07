# Parecer de Código — Tarefa 6

**Veredito:** APONTAMENTOS

## Apontamentos (bloqueiam)

1. **O reenvio da tentativa pode descartar uma aprovação válida** — `apps/api/src/modules/payments/payment-result.service.ts:57`  
   **Regra violada** — `docs/architecture.md:147` define a resposta autenticada da cobrança como fonte de confirmação e exige controle atômico por pedido em concorrência.  
   **Prejuízo concreto** — O prazo de 10 segundos cobre a comunicação com o gateway. Se a gravação aguardar uma conexão ou a trava da conta, um reenvio da mesma tentativa pode substituir a reserva após 15 segundos. O retorno antecipado por divergência da reserva descarta a resposta `APPROVED` antes de conferir a associação. O POST pode então retornar `201 PENDING` e deixar o pedido aberto, com a concessão dependente de outro evento. A reserva deve continuar protegendo o despacho, com a aprovação autenticada da mesma tentativa decidida pela correlação e pelo controle transacional por pedido.

## Sugestões (não bloqueiam)

- Declarar `PaymentResult` como união discriminada, exigindo `details` para `APPROVED`, para tornar o contrato do adaptador verificável pela tipagem.

## Observações fora do escopo deste diff

- Nenhuma.

A migração foi aplicada no banco isolado. Os 46 testes E2E de checkout e webhook passaram com dublê. O cenário do apontamento foi identificado por análise do código.
