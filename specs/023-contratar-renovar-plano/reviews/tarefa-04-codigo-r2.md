# Parecer de Código — Tarefa 4

**Veredito:** APROVADO

## Apontamentos (bloqueiam)

Nenhum. O reenvio após falha de comunicação reutiliza o registro e a chave do gateway. A seleção da tentativa é serializada por pedido, a chamada ao gateway ocorre fora da transação e a atualização condicional impede que uma reserva antiga sobrescreva o resultado de uma reserva mais recente.

As migrações foram aplicadas e os 20 testes de checkout passaram no PostgreSQL isolado, com dublê do Mercado Pago. O diff passou em `git diff --check`.

## Sugestões (não bloqueiam)

- Cobrir a disputa pela criação da primeira tentativa com duas requisições iniciadas simultaneamente e chaves distintas. O teste atual dispara as repetições depois que o primeiro envio já entrou no dublê e protege a concorrência durante a chamada externa.

## Observações fora do escopo deste diff

- Tentativas legadas sem `submissionId` continuam consultáveis como pendentes. Se uma delas tiver sido gravada antes de uma falha que impediu a entrega ao gateway, seus dados não permitem associar o reenvio com segurança. O teste cobre o bloqueio conservador de uma nova tentativa nesse cenário.
