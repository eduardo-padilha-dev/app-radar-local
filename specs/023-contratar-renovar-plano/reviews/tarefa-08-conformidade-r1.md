# Parecer de Conformidade — Tarefa 8

**Veredito:** APONTAMENTOS

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA10 — Declarar as três variáveis do Mercado Pago com valores vazios | atendido | `apps/api/.env.example:9` e `apps/api/test/payment-webhook.e2e-spec.ts:35` |
| CA10 — Cobrir assinatura válida e inválida, confirmação após análise, repetição e aviso fora de ordem com dublê e verificação no banco | atendido na execução local | `apps/api/test/payment-webhook.e2e-spec.ts:187`, `:216`, `:297` e `:352`. Os 19 testes passaram no banco descartável. |
| CA10 — Executar a suíte no CI | pendente de evidência remota | `.github/workflows/ci.yml:4` e `:60`. O workflow já inclui a suíte, e o implementador verificou seu equivalente local em uma cópia limpa. A branch ainda não tem PR publicado. |
| CA10 — Demonstrar aprovação, recusa e análise em sandbox, com entrega real do webhook ou demonstração na Atividade 15 | pendente de evidência manual | `README.md:175` e `:179`. A configuração de sandbox está pendente. A documentação prevê a alternativa da Atividade 15 caso o túnel falhe. |

## Apontamentos

1. **O roteiro pede uma transição que o cenário `CONT` não produz no sandbox** — `README.md:188`  
   Critério violado — CA10, distinguir os três resultados na demonstração com cartão de teste e provar a confirmação de um pagamento pendente pela suíte com dublê. `specs/023-contratar-renovar-plano/spec.md:28`  
   Evidência — O roteiro orienta a encerrar a sessão com o pedido em análise e aguardar uma aprovação do gateway. O enunciado da Atividade 14 informa que `CONT` permanece em análise no sandbox. O próprio enunciado usa uma cobrança `APRO` para demonstrar a entrega real do webhook e reserva a transição de análise para aprovado ao teste automatizado.
