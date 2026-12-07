# Parecer de Conformidade — Tarefa 4

**Veredito:** APONTAMENTOS

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA4 — Reutilizar a tentativa e a chave em envios repetidos, preservando o pedido e a validade enquanto o resultado for desconhecido | não atendido | `apps/api/src/modules/payments/checkout.service.ts:117`, `apps/api/src/modules/payments/checkout.service.ts:145`, `apps/api/test/checkout.e2e-spec.ts:400` |
| CA5 — Consultar a recusa, repetir a requisição antiga sem abrir tentativa e permitir nova tentativa deliberada com registro e chave próprios, sem conceder dias pela recusa | atendido | `apps/api/src/modules/payments/checkout.service.ts:63`, `apps/api/src/modules/payments/checkout.service.ts:158`, `apps/api/test/checkout.e2e-spec.ts:473` |

A suíte `checkout.e2e-spec.ts` passou com 18 de 18 testes no banco isolado da revisão, com dublê do gateway.

## Apontamentos

1. **O reenvio após uma falha de comunicação só devolve a tentativa pendente** — `apps/api/src/modules/payments/checkout.service.ts:145`  
   Critério violado: CA4, “o sistema reutilizará a tentativa e sua chave de idempotência, sem duplicar a cobrança” (`specs/023-contratar-renovar-plano/spec.md:22`).  
   Evidência: a tentativa é registrada antes da chamada externa. Se a comunicação falhar antes de o gateway receber a cobrança, a mesma requisição retorna `PENDING` em todos os reenvios, sem reaproveitar a chave em uma chamada ao gateway. Uma requisição com outra chave retorna `409`. Nesse cenário, o gateway não tem cobrança para notificar e o pedido segue pendente mesmo após o reenvio explícito. O teste em `apps/api/test/checkout.e2e-spec.ts:455` demonstra a preservação da tentativa e da validade, e a asserção na linha 470 exige apenas uma chamada externa. Ele não demonstra o reaproveitamento da chave do gateway quando o envio anterior pode não ter chegado.
