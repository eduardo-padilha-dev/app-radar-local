# Plano — Issue #23

## Decisões técnicas

- Criar `Order` e `Payment` no Prisma, com relação de um desenvolvedor para vários pedidos e de um pedido para várias tentativas. Guardar valores monetários como Decimal com duas casas no PostgreSQL e moeda BRL. O pedido aberto é único por conta e o ID de pagamento do gateway é único por provedor quando presente. Versionar as restrições no PostgreSQL junto com a migration.
- Concentrar o fluxo HTTP em `apps/api/src/modules/payments/` e o acesso ao Mercado Pago em `apps/api/src/integrations/mercado-pago/`. Reusar o cookie de sessão, a autorização de desenvolvedor, a validação de origem nas mutações da interface, os DTOs, o envelope de resposta e o filtro global. A consulta e a cobrança verificam o dono do pedido no serviço. Apenas o webhook é público no módulo.
- Contrato previsto: `POST /checkout/orders` inicia ou retoma, `GET /checkout/orders/:id` devolve a situação registrada e a validade, `GET /checkout/configuration` entrega a chave pública e os dados de inicialização do pagador autenticado, `POST /checkout/orders/:id/payments` envia uma tentativa e `POST /webhooks/mercadopago` recebe notificações. O frontend envia o token e os dados permitidos do Brick e descarta o valor devolvido pelo formulário. O DTO conserva a validação estrita do projeto.
- Vincular um identificador estável de envio do cliente à tentativa local para distinguir repetição de nova tentativa, inclusive após recusa. Gravar a tentativa antes da requisição externa e usar o ID interno dela como chave de idempotência do gateway. Enviar o ID do pedido em `external_reference` e o ID local da tentativa em metadados para correlacionar uma notificação que chegue antes da resposta HTTP. Serializar a seleção da tentativa ativa no banco e manter a chamada de rede fora da transação. Token, dados do cartão e documento do pagador ficam fora do banco e dos logs.
- Normalizar respostas do gateway em um único fluxo de atualização. Conferir identificador, associação à tentativa e ao pedido, valor, moeda e conta recebedora esperada da integração. Usar `Order.accessGrantedAt` e atualização condicional do pedido para conceder acesso uma vez. Gravar a confirmação do pagamento e atualizar a validade na mesma transação, com atualização serializada da validade da conta e sem regressão do estado pago.
- Validar a assinatura do webhook com o segredo do ambiente antes da consulta autenticada à [API de Pagamentos](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-api-payments/get-payment/get). Separar o estado da tentativa do estado do pedido. Preparar configuração de exemplo com as três variáveis vazias e testes com credenciais fictícias e dublê do gateway. [Criação de pagamentos](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-api-payments/create-payment/post) · [Webhooks](https://www.mercadopago.com.br/developers/en/docs/checkout-api-payments/additional-content/your-integrations/notifications/webhooks?scope=prod)

## Tarefas

- [x] **Tarefa 1 — Abrir ou retomar o pedido**
  - Cobre: CA1, criação e retomada.
  - Teste primeiro: no PostgreSQL de teste, abrir o checkout autenticado e verificar um pedido de R$ 9,90 em BRL, equivalente a 990 centavos, persistido como Decimal. Disparar dois inícios concorrentes para a mesma conta e conferir um único pedido aberto com o mesmo ID nas respostas. Com o pedido anterior pago, iniciar outro e preservar o anterior. O RED é a ausência da rota, da persistência e da proteção contra concorrência.
  - Arquivos previstos: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/app.module.ts`, `apps/api/src/modules/payments/`, `apps/api/test/checkout.e2e-spec.ts`.

- [x] **Tarefa 2 — Consultar o próprio pedido**
  - Cobre: CA2, consulta, e CA6, preservação e consulta após nova sessão.
  - Teste primeiro: consultar o pedido com a sessão do dono, exigir `401` sem sessão ou com sessão expirada e recusar outra conta sem revelar o pedido. Fazer novo login do dono e recuperar o mesmo ID e a validade registrada. O RED é a ausência da consulta privada.
  - Arquivos previstos: `apps/api/src/modules/payments/`, `apps/api/test/checkout.e2e-spec.ts`.

- [x] **Tarefa 3 — Enviar a cobrança ao gateway**
  - Cobre: CA1, valor da cobrança, CA2, autorização para cobrar, e CA3, cobrança e chave pública na API.
  - Teste primeiro: com um dublê do gateway, verificar que a tentativa já existe antes da chamada e que a requisição usa valor do pedido, e-mail da conta, uma parcela, referência do pedido e chave da tentativa. Conferir a persistência do ID externo e o retorno da chave pública pela API. Enviar campo de valor indevido, usar sessão ausente e usar outra conta. Cada caso deve terminar sem chamada ao gateway. O RED é a ausência das rotas, do adaptador e do registro de pagamento.
  - Arquivos previstos: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/modules/payments/`, `apps/api/src/integrations/mercado-pago/`, `apps/api/src/config/environment.ts`, `apps/api/test/checkout.e2e-spec.ts`.

- [x] **Tarefa 4 — Controlar a repetição de tentativas**
  - Cobre: CA4 e CA5.
  - Teste primeiro: simular envio concorrente, timeout e repetição do mesmo envio. Conferir uma única tentativa ativa, a mesma chave de idempotência em qualquer reenvio ao gateway e a validade intacta enquanto o resultado for desconhecido. Após recusa confirmada, repetir a requisição antiga e comprovar que ela não abre tentativa. Enviar uma nova tentativa deliberada no mesmo pedido e verificar novo registro e nova chave. O RED é a falta de distinção entre repetição, estado desconhecido e nova tentativa.
  - Arquivos previstos: `apps/api/src/integrations/mercado-pago/mercado-pago.service.ts`, `apps/api/src/modules/payments/`, `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/` se a restrição exigir ajuste, `apps/api/test/checkout.e2e-spec.ts`.

- [x] **Tarefa 5 — Validar e consultar o webhook**
  - Cobre: CA7.
  - Teste primeiro: enviar aviso sem sessão com assinatura inválida e exigir `401`, zero consultas ao dublê e banco intacto. Com assinatura válida, consultar pelo ID do aviso e testar divergência de pedido, tentativa, valor, moeda ou recebedor. Cobrir também o aviso que chega antes da resposta da cobrança e verificar a associação pelos dados autenticados. O RED é a ausência da validação e da consulta autenticada.
  - Arquivos previstos: `apps/api/src/integrations/mercado-pago/`, `apps/api/src/modules/payments/`, `apps/api/test/payment-webhook.e2e-spec.ts`.

- [x] **Tarefa 6 — Confirmar o pedido uma vez**
  - Cobre: CA6, confirmação sem sessão, CA8, confirmação e concessão, e CA9.
  - Teste primeiro: aprovar pela resposta da cobrança e, em outro cenário, por webhook após estado pendente. Conferir pagamento, pedido e validade para primeira contratação, plano ativo e plano vencido. Simular falha ao atualizar a validade e verificar rollback. Concorrer resposta com webhook, repetir avisos, incluir aviso antigo e aprovação de outra tentativa do mesmo pedido. Conferir um registro por ID do gateway, pedido ainda pago e uma única concessão. O RED é a ausência da atualização transacional e da proteção por pedido.
  - Arquivos previstos: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/integrations/mercado-pago/mercado-pago.service.ts`, `apps/api/src/modules/payments/`, `apps/api/test/checkout.e2e-spec.ts`, `apps/api/test/payment-webhook.e2e-spec.ts`.

- [x] **Tarefa 7 — Apresentar o checkout e a situação do pedido**
  - Cobre: CA3, Card Payment Brick, CA4 e CA5, experiência de reenvio e retentativa, CA6, retomada visual, e CA8, estado pago e validade na tela.
  - Teste primeiro: com dublês do Brick e da API, abrir o checkout pela área privada, inicializar o Brick com a chave pública e conferir o envio sem valor nem dados brutos do cartão. Verificar bloqueio de clique duplo, retomada do mesmo pedido após recarregar ou entrar novamente, estado em análise sem nova tentativa, recusa com nova tentativa e aprovação com validade exibida. O RED é a ausência do checkout na área autenticada.
  - Arquivos previstos: `apps/web/src/features/payments/`, `apps/web/src/features/auth/PrivateAreaPage.vue`, `apps/web/src/app/router/index.ts`, `apps/web/src/shared/http/client.ts`, `apps/web/src/shared/http/client.spec.ts`.

- [x] **Tarefa 8 — Validar a entrega em sandbox e no CI**
  - Cobre: CA10.
  - Teste primeiro: executar a suíte de integração com banco limpo e sem credenciais reais, incluindo assinatura válida e inválida, confirmação após análise, repetição e aviso fora de ordem. Verificar que a configuração de exemplo declara as três variáveis com valores vazios. Realizar a demonstração manual com `APRO`, `OTHE` e `CONT`. Verificar a entrega real pelo túnel ou registrar a demonstração do webhook para a Atividade 15 caso o túnel não funcione. O RED inicial é a ausência da configuração documentada e de um fluxo verificável pelos três resultados em sandbox.
  - Arquivos previstos: `apps/api/.env.example`, `apps/api/test/payment-webhook.e2e-spec.ts`, `README.md`, `.github/workflows/ci.yml` se o job precisar de configuração adicional para o dublê.

- [x] **Tarefa 9 — Retomar o envio do pagamento após recarregar a página**
  - Cobre: CA4, repetição da mesma tentativa, e CA6, retomada do pedido.
  - Teste primeiro: com dublês da API e do Brick, simular perda de conexão antes de o POST chegar à API, recarregar a página e recuperar o mesmo pedido. Verificar que o checkout permite informar os dados novamente e usa o identificador original no reenvio, preservando a validade enquanto o resultado for desconhecido. Cobrir também a tentativa local pendente sem confirmação do gateway e verificar que o reenvio reutiliza a chave de idempotência no provedor. O RED é a retomada presa na consulta, sem opção de reenviar.
  - Arquivos previstos: `apps/web/src/features/payments/`, `apps/api/src/modules/payments/` e `apps/api/test/checkout.e2e-spec.ts` se a recuperação exigir ajuste no contrato da consulta.

## Critérios sem tarefa
