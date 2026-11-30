# Parecer de Código — Tarefa 9

**Veredito:** APONTAMENTOS

## Apontamentos (bloqueiam)

1. **O armazenamento de fallback pode trocar a chave do reenvio entre abas.** `apps/web/src/features/payments/useCheckout.ts:79–91`, `:343–348`  
   **Regra violada.** A arquitetura §5.2, linhas 442–447, define que a chave de idempotência identifica o envio que será retomado após uma falha de comunicação.  
   **Prejuízo concreto.** Se a gravação no `sessionStorage` falhar em duas abas e os dois POSTs falharem antes de chegar à API, ambas gravam na mesma entrada do `localStorage`. A segunda sobrescreve a chave da primeira. Ao recarregar, a primeira aba reenvia com a chave da segunda. Confirmei em memória que estourar a quota do `sessionStorage` pode deixar o `localStorage` operacional. A troca ocorre antes de existir uma tentativa no servidor que permita recuperar a chave original.

## Sugestões (não bloqueiam)

Nenhuma.

## Observações fora do escopo deste diff

O lint apontou um aviso preexistente em `apps/api/test/registration.e2e-spec.ts:334`.

`npm test` passou com 285 testes, usando banco isolado e dublês dos provedores. Lint e verificação de tipos também passaram. Os testes confirmam que, com `sessionStorage` operacional, duas abas preservam suas próprias chaves e que a recusa confirmada pelo POST continua visível quando o GET seguinte falha.
