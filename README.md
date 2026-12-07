# Radar Local

O Radar Local ajuda desenvolvedores freelancers a encontrar estabelecimentos
sem site próprio identificado e a organizar o acompanhamento dos contatos com
possíveis clientes.

## Sobre o projeto

O desenvolvedor pesquisa por cidade e estado, com ramo de atividade opcional,
e pode salvar estabelecimentos de interesse para acompanhar o status do contato
e registrar, opcionalmente, o valor de um projeto aceito ou finalizado.
A negociação acontece fora da plataforma.

O produto prevê uma demonstração limitada e um plano de acesso por 30 dias,
com renovação manual. Preço e limites do plano ainda estão em definição.

O Radar Local inclui cadastro, confirmação de e-mail, login, gestão de sessões
e contratação de plano por cartão com Checkout Transparente do Mercado Pago.
As migrations criam o schema do projeto em um banco vazio.

## Autores

- [Eduardo Padilha do Nascimento](https://github.com/eduardo-padilha-dev)

## Documentação

- [PRD — problema, escopo, histórias e regras de negócio](docs/prd.md)
- [Jornada de contratação e renovação do plano](docs/user-flows.md)
- [Tokens de design, telas e link do protótipo](docs/design-tokens.md)
- [Ficha da disciplina — indicadores e entregas](docs/checklist.md)
- [Arquitetura — stack, estrutura e modelo de dados](docs/architecture.md)

## Stack

- NestJS
- Prisma
- PostgreSQL
- Vue

## Protótipo

[Abra a apresentação desktop do Radar Local](https://www.figma.com/proto/1CkMDJeQzb7jj7eLUlTgII/Radar-Local?node-id=3-21788&starting-point-node-id=3%3A21788).

## Em produção

- [Frontend](https://radar-local-web-dmi8.onrender.com/)
- [API](https://radar-local-api-dmi8.onrender.com/)
- [Swagger](https://radar-local-api-dmi8.onrender.com/docs)

### Configuração do deploy

No Neon, crie um projeto com PostgreSQL 16 em AWS São Paulo. No Render, use
a raiz do monorepo e Node.js 24 para os dois serviços.

| Serviço | Build | Start ou pasta de publicação |
| --- | --- | --- |
| API (Web Service Free) | `npm ci --include=dev && cd apps/api && npx prisma generate && npx prisma migrate deploy && npm run build` | `npm run start:prod -w apps/api` |
| Frontend (Static Site) | `npm ci --include=dev && npm run build -w apps/web` | `apps/web/dist` |

Com os endereços padrão do Render, defina `VITE_API_URL=/api` antes do build
e adicione os rewrites abaixo ao Static Site, nesta ordem.

| Origem | Destino |
| --- | --- |
| `/api/*` | `https://radar-local-api-dmi8.onrender.com/*` |
| `/*` | `/index.html` |

Na API, configure as variáveis pelo painel do serviço.

| Variável da API | Valor |
| --- | --- |
| `DATABASE_URL` | URL do Neon com pooler para as consultas da aplicação |
| `DIRECT_URL` | URL direta do Neon para a CLI do Prisma |
| `JWT_SECRET` | Segredo novo e exclusivo para o deploy |
| `RESEND_API_KEY` | Chave do Resend para envio de e-mails |
| `EMAIL_FROM` | Remetente de um domínio verificado no Resend |
| `CORS_ORIGIN`, `WEB_URL` | URL HTTPS pública do frontend |
| `PAGAMENTO_ACCESS_TOKEN` | Access Token de teste do Mercado Pago |
| `PAGAMENTO_PUBLIC_KEY` | Public Key de teste do mesmo par, usada pelo Brick |
| `PAGAMENTO_WEBHOOK_SECRET` | Assinatura secreta do webhook de teste |

O rewrite de `/api/*` mantém as chamadas do navegador na origem do frontend,
onde o cookie de sessão `SameSite=Lax` pode ser usado. A URL direta da API atende
o Swagger e recebe o webhook. Se frontend e API usarem subdomínios HTTPS do
mesmo domínio registrável, `VITE_API_URL` também pode apontar diretamente para a API.

Para um teste inicial sem domínio verificado, use `EMAIL_FROM=onboarding@resend.dev`
e cadastre o e-mail da própria conta do Resend. Para confirmar cadastros com
outros e-mails, verifique um domínio no Resend e atualize `EMAIL_FROM`.

Valide o Swagger em `/docs`, o cadastro, a confirmação por e-mail, o login e a
recarga de uma rota interna do frontend.

No modo de teste do Mercado Pago, configure notificações de pagamento para
`/webhooks/mercadopago` na API pública. Valide um pagamento pelo site publicado,
a entrega da notificação com HTTP 200 e a atualização do pedido.

## Quick Start

Requisitos: Node.js 24.x, npm 11.x e Docker com Compose.

Em um checkout novo, execute na raiz:

```bash
npm ci
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

Configure `apps/api/.env`:

```dotenv
DATABASE_URL="postgresql://app:app@127.0.0.1:5433/appdb?schema=public"
DIRECT_URL="postgresql://app:app@127.0.0.1:5433/appdb?schema=public"
TEST_DATABASE_URL="postgresql://app:app@127.0.0.1:5433/appdb_test?schema=public"
JWT_SECRET=""
RESEND_API_KEY="sua-chave-do-resend"
EMAIL_FROM="cadastro@seu-dominio.example"
WEB_URL="http://localhost:5173"
CORS_ORIGIN="http://localhost:5173"
```

Gere uma chave de sessão para o ambiente local e copie o resultado para
`JWT_SECRET` no `apps/api/.env` antes de iniciar a API. Guarde a chave apenas
nesse arquivo.

```bash
node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))'
```

Para enviar o e-mail de confirmação em um cadastro manual, substitua os exemplos
de `RESEND_API_KEY` e `EMAIL_FROM` por uma chave do Resend e um remetente
autorizado. Guarde a chave apenas no `.env` da API.

Configure `apps/web/.env`:

```dotenv
VITE_API_URL="http://localhost:3000"
```

Suba o PostgreSQL e aguarde o `pg_isready` informar que o banco aceita conexões.
A porta local é 5433. Dentro do contêiner, o PostgreSQL usa a porta 5432.

```bash
docker compose up -d
docker compose exec db pg_isready -U app -d appdb
```

Aplique as migrations e gere o cliente Prisma:

```bash
npm exec -w apps/api -- prisma migrate deploy
npm exec -w apps/api -- prisma generate
```

Em terminais separados, partindo da raiz, execute `npm run api` para iniciar a
API em <http://localhost:3000> e `npm run web` para iniciar o frontend em
<http://localhost:5173>. Use `Ctrl+C` para parar cada servidor.
`npm start` inicia a API sem recarregamento automático.

### Entrar na conta e consultar a API pelo Swagger

1. Em um banco novo, crie uma conta em [Criar conta](http://localhost:5173/criar-conta).
   Para demonstrar a confirmação de e-mail, use um endereço que você possa
   acessar e abra o link recebido. Se o link expirar ou o envio inicial ficar
   sem confirmação, solicite outro na tela de confirmação. O login e a gestão
   de sessões também funcionam enquanto o e-mail está pendente.
2. Abra [Entrar](http://localhost:5173/entrar), informe o e-mail e a senha e
   confirme que a área privada abriu. A API entrega o JWT no cookie
   `HttpOnly` `radar_session`, que o navegador guarda e envia automaticamente.
3. Na mesma janela ou perfil do navegador, abra o [Swagger](http://localhost:3000/docs/).
   Use `localhost` nas duas abas. Em `GET /auth/session`, clique em
   **Try it out** e **Execute**. A resposta `200` contém o perfil em `data`.
   Em `GET /auth/sessions`, a resposta `200` lista as sessões da conta e
   identifica a atual com `isCurrent: true`.
4. Para conferir as recusas, execute `GET /auth/session` no Swagger em uma
   janela privada sem login (`401`). Na janela autenticada como desenvolvedor,
   execute `GET /admin/access` (`403`). Para ver a validação dos campos,
   envie `{}` em `POST /auth/register` no Swagger (`400`).

O `CORS_ORIGIN` do Quick Start permite o login e as alterações de sessão
a partir do frontend. O Swagger usa a origem da API, então o login direto no
Swagger retorna `403` com essa configuração. Use **Entrar** para iniciar a
sessão e faça as consultas no Swagger com o cookie da mesma janela.

### Demonstrar a criação, revogação e remoção de sessões

1. Depois de entrar na conta, repita o login com a mesma conta em outra
   janela privada ou outro perfil do navegador. Cada login cria uma sessão.
2. Na primeira janela, execute novamente `GET /auth/sessions` no Swagger.
   Confira as duas sessões ativas e o indicador da sessão atual.
3. Na área privada da primeira janela, em **Minhas sessões**, clique em
   **Revogar** na outra sessão. Execute a consulta no Swagger novamente e
   confira que a outra sessão aparece como `revoked`.
4. Na área privada, clique em **Remover** na sessão revogada. Repita a
   consulta no Swagger para confirmar que a sessão saiu da lista e a
   sessão atual continua ativa.

### Demonstrar pagamentos em sandbox

Após o Quick Start, use as credenciais de teste da mesma aplicação em
**Suas integrações**. Configure o webhook antes de executar os cenários de
pagamento. [Compra de teste com cartão no Mercado Pago](https://www.mercadopago.com.br/developers/pt/docs/checkout-bricks/integration-test/test-payment-flow).

| Variável | Valor fornecido pelo ambiente |
| --- | --- |
| `PAGAMENTO_ACCESS_TOKEN` | Access Token de teste, com prefixo `TEST-`. |
| `PAGAMENTO_PUBLIC_KEY` | Public Key de teste, com prefixo `TEST-`. A API fornece essa chave ao formulário. |
| `PAGAMENTO_WEBHOOK_SECRET` | Assinatura secreta gerada ao configurar o webhook da aplicação. |

O Radar Local exige o prefixo `TEST-` nas duas credenciais. O Mercado Pago
documenta Access Tokens de teste com prefixo `APP_USR` para algumas integrações.
Se o painel fornecer esse formato para sua aplicação, a demonstração fica
bloqueada nesta versão. [Credenciais do Mercado Pago](https://www.mercadopago.com.br/developers/pt/docs/checkout-bricks/additional-content/your-integrations/credentials).

#### Configurar a entrega do webhook

1. Abra um túnel HTTPS que encaminhe para a API local na porta 3000. No painel
   da mesma aplicação do Mercado Pago, em **Webhooks → Configurar notificações**,
   registre a URL pública do túnel com o caminho `/webhooks/mercadopago` em
   **URL modo teste**, selecione **Pagamentos** (`payment`) e salve.
   [Webhooks do Mercado Pago](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-payments/additional-content/your-integrations/notifications/webhooks).
2. Forneça as três variáveis no ambiente da API ou no `apps/api/.env` local,
   usando o segredo gerado pelo painel, e reinicie a API antes da compra de teste.
3. Se o túnel falhar, faça a demonstração da entrega do webhook na **Atividade
   15**. Configure a **URL modo teste** com o endereço HTTPS da API publicada
   seguido de `/webhooks/mercadopago` e use o cenário `APRO` para conferir a
   entrega e o pedido.

#### Conferir os três resultados no checkout

1. Entre como desenvolvedor com um e-mail diferente do usado na conta do
   Mercado Pago. Abra **Contratar ou renovar plano** na área privada e confira
   o pedido de R$ 9,90.
2. Preencha o formulário com os dados de um cartão de teste e use o código
   do cenário no campo do nome do titular. Siga a tabela oficial para os dados
   do cartão e do documento. [Cartões de teste do Mercado Pago](https://www.mercadopago.com.br/developers/pt/docs/checkout-bricks/integration-test/test-cards).
3. Execute os cenários nesta ordem e confira os resultados no Radar Local.

   | Titular | Ação e resultado esperado |
   | --- | --- |
   | `OTHE` | A tela mostra **Pagamento recusado**. A validade continua como antes e **Tentar novamente** reabre o formulário para o mesmo pedido. |
   | `APRO` | Use **Tentar novamente** no pedido anterior. A tela mostra **Pedido pago** e a validade atualizada em 30 dias. Na inspeção do túnel ou no painel de notificações do Mercado Pago, confira o HTTP `200` da entrega para o mesmo ID de pagamento. |
   | `CONT` | Use **Fazer nova renovação** para abrir outro pedido. O pagamento permanece em análise no sandbox e a validade anterior é preservada. Recarregue a página ou entre novamente e use **Consultar pedido** para verificar o mesmo pedido. |

A confirmação de um pagamento em análise é demonstrada pelo teste com dublê em
[`payment-webhook.e2e-spec.ts`](apps/api/test/payment-webhook.e2e-spec.ts).
O teste simula o webhook de aprovação sem sessão, verifica no banco o pedido
pago, o pagamento aprovado e a extensão da validade em 30 dias, e consulta a
nova validade após o login.

### Testes locais

Com o PostgreSQL ativo, crie o banco separado uma vez por volume do Docker:

```bash
docker compose exec db createdb -U app appdb_test
```

A suíte de integração usa `TEST_DATABASE_URL` e aplica as migrations ao banco de
teste. O nome desse banco deve terminar em `_test`. Os testes de cadastro e confirmação
simulam o envio de e-mail. No CI, a suíte de pagamentos usa credenciais fictícias e um
dublê do gateway. Os testes conferem no banco os efeitos de assinatura válida e
inválida, confirmação de pagamento em análise e avisos repetidos ou fora de ordem.

Para verificar a API, execute na raiz:

```bash
npm run test -w apps/api
npm run test:e2e -w apps/api
npm run lint -w apps/api
```

Para conferir também o frontend, use `npm test` e `npm run lint` na raiz.
`npm run typecheck` verifica os tipos e `npm run build` compila os dois apps.

O npm usa workspaces (`apps/*`) e um único `package-lock.json` na raiz.
Não use yarn ou pnpm. `.env`, `node_modules/`, builds e o cliente Prisma gerado
não são versionados. O `.env.example` documenta as variáveis sem credenciais.

Para parar o banco, use `docker compose stop`; para retomar, `docker compose start`.
`docker compose down` remove o container, preservando os dados no volume.
