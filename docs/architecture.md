# 🛠️ Architecture / Software Design Document

**Projeto:** Radar Local
**Versão:** 1.0 · entrevista consolidada para leitura do aluno
**Última atualização:** 2026-10-29

Este documento define onde as coisas moram e como se chamam. O comportamento
continua no PRD; DTOs específicos, telas e estados nascem na spec de cada história.
Na Atividade 08, o setup gera somente a fundação, sem regras de negócio.

## 🤖 1. Fontes de Contexto para a IA

| Fonte | Onde consultar | Serve para |
| :--- | :--- | :--- |
| Constituição | `.agents/rules/utf-rules.md`, via `AGENTS.md` | Fases do SDD, aprovação, TDD, revisão e Git |
| Fluxos e subagentes | `.agents/workflows/` e `.agents/agents/` | Entrevistas, setup, execução e tutor |
| Produto | `docs/prd.md` | Glossário, atores, histórias e regras |
| Jornada | `docs/user-flows.md` | Pagamento independente da presença do usuário |
| Design | `docs/design-tokens.md` e o [Figma](https://www.figma.com/design/1CkMDJeQzb7jj7eLUlTgII/Radar-Local) | Tokens e protótipo |
| Disciplina | `docs/checklist.md` | Stack fixa, indicadores e entregas |
| Ferramentas | Documentação oficial referenciada aqui; Context7 quando disponível | Conferir padrões e compatibilidade |

Context7 não estava disponível nesta sessão. As consultas usaram documentação
oficial. Instalar o MCP globalmente permanece tarefa de ambiente; este documento
não configura ferramentas nem registra credenciais.

## 📦 2. Stack Tecnológica

As linhas representam versões principais, sem atualização automática de major.
Versões exatas e dependências transitivas ficarão nos manifestos e lockfiles,
criados no setup. Nenhuma dependência direta entra sem declaração aqui.

| Peça | Linha | Motivo |
| :--- | :--- | :--- |
| Runtime | Node.js 24.x e npm 11.x | Aproveitar o ambiente instalado; conferir mínimos no setup |
| Linguagem | TypeScript 6.x | Tipagem nos dois apps e compatibilidade com o gerador NestJS 12 |
| Backend | NestJS 12.x | Stack fixa; projeto ESM para o Vitest escolhido |
| ORM | Prisma ORM 7.x | Linha estável suportada; Prisma 8 ainda em release candidate na consulta |
| Banco | PostgreSQL 16.x | Banco local em Docker conforme a Atividade 08; mesmo major previsto no CI e na produção |
| Frontend | Vue 3.x | Escolhido pelo aluno pela facilidade inicial, sem experiência prévia nos frameworks |
| Build web | Vite 8.x | Servidor de desenvolvimento e build |
| Navegação | Vue Router 5.x | Biblioteca oficial; carregamento por rota |
| Estilo | CSS puro | Seguir os tokens sem biblioteca de estilos ou componentes |
| Testes | Vitest 5.x em ambos | Uma ferramenta para aprender e operar |
| Lint API | oxlint | Manter o padrão do gerador oficial NestJS 12 |
| Lint web | ESLint 10.x | Verificar TypeScript e Vue |
| Banco em nuvem | Neon, São Paulo | Provedor permitido pela ficha |
| Estabelecimentos | Geoapify Places API v2 e Place Details API v2 | Busca e armazenamento do histórico com atribuição |
| Pagamento | Mercado Pago Checkout Transparente, API de Pagamentos | Compra avulsa por cartão com Card Payment Brick e confirmação por webhook em sandbox |
| E-mail | Resend API | Confirmação pelo backend; domínio verificado para usuários reais |

Os provedores externos serão acessados por adaptadores no backend com `fetch`
nativo, sem SDK obrigatório. Na US08, o frontend usa o Card Payment Brick do
Mercado Pago e envia o token do cartão. O backend consulta e cria pagamentos
pela API de Pagamentos. A spec registra o contrato com o gateway e a validação
do webhook.

### Dependências auxiliares previstas

As linhas compatíveis destes pacotes serão conferidas, propostas ao aluno e
registradas antes da instalação no setup ou na história que os introduzir.
Esta lista declara finalidade e pacote, sem autorizar bibliotecas adicionais.

| Grupo | Pacotes | Finalidade |
| :--- | :--- | :--- |
| Runtime NestJS | `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `reflect-metadata`, `rxjs` | Servidor HTTP e infraestrutura do framework |
| Configuração e contrato | `@nestjs/config`, `@nestjs/jwt`, `@nestjs/swagger` | Ambiente, JWT e OpenAPI |
| Validação | `class-validator`, `class-transformer` | DTOs e ValidationPipe |
| Prisma 7 | `prisma`, `@prisma/client`, `@prisma/adapter-pg`, `pg`, `dotenv` | CLI, cliente, driver e ambiente da CLI |
| Build e tipos | `@nestjs/cli`, `@nestjs/schematics`, `@vitejs/plugin-vue`, `vue-tsc`, `@vue/tsconfig`, `@types/node`, `@types/express`, `@types/pg` | Geração, compilação e tipos |
| Testes | `@nestjs/testing`, `@vue/test-utils`, `jsdom`, `supertest`, `@types/supertest` | Módulos NestJS, componentes Vue, DOM e chamadas HTTP |
| Lint API | `oxlint` | Lint padrão do NestJS 12 |
| Lint web | `@eslint/js`, `typescript-eslint`, `eslint-plugin-vue`, `vue-eslint-parser`, `globals` | ESLint para TypeScript e Vue |

### Ratificações do setup — Atividade 08

- Geradores oficiais: `@nestjs/cli` 12.0.11 e `create-vue` 3.24.0, compatíveis com Node.js 24.21.0.
- API em ESM, com Vitest e oxlint; frontend também em ESM.
- Vitest 5.x nos dois apps e `@vitest/coverage-v8` 5.x na API; os geradores emitiram Vitest 4.x, ajustado à linha já declarada neste documento.
- oxlint 1.x nos dois apps, `oxlint-tsgolint` 7.x para análise de tipos da API e ESLint 10.x complementar no frontend.
- API: `prettier` 3.x e `source-map-support` 0.5.x, auxiliares padrão para formatação e rastreamento de erros.
- Web: `@tsconfig/node24` 24.x e `@types/jsdom` 30.x, configurações e tipos do ambiente de desenvolvimento e testes.
- Web: `@vitest/eslint-plugin` 1.x, `@vue/eslint-config-typescript` 14.x, `eslint-plugin-oxlint` 1.x e `jiti` 2.x, integração do lint gerada pelo Vue.
- Web: `npm-run-all2` 9.x e `vite-plugin-vue-devtools` 8.x, execução de scripts e inspeção local do Vue.
- Prisma CLI, cliente e adaptador PostgreSQL 7.10.x; driver `pg` 8.x, `dotenv` 17.x e `@nestjs/config` 12.x para carregar o ambiente dos dois programas.
- Não instalar `@nestjs/mau`, nem manter o script `deploy` emitido pelo Nest: deploy pertence à Atividade 15.
- Nenhuma instalação ou configuração do NestJS Observe; o arquivo promocional `apps/api/AGENTS.md` emitido pelo CLI foi removido.

Dependência direta adicional emitida por gerador precisa ser justificada e
registrada antes de permanecer no projeto. Não instalar ferramentas só porque
são oferecidas pelo gerador.

Fontes: [NestJS 12](https://docs.nestjs.com/migration-guide),
[Prisma 7 versus 8](https://www.prisma.io/docs/orm/release-status),
[bancos Prisma 7](https://docs.prisma.io/docs/orm/v7/reference/supported-databases),
[Vue e TypeScript](https://vuejs.org/guide/typescript/overview.html),
[Vite 8](https://v8.vite.dev/blog/announcing-vite8),
[Vue Router 5](https://router.vuejs.org/guide/migration/v4-to-v5.html),
[Vitest 5](https://vitest.dev/blog/vitest-5),
[ESLint 10](https://eslint.org/blog/2026/02/eslint-v10.0.0-released/).

### 🧱 2.1. Backend — regras estruturais

- **Camadas — ID6/ID8:** módulos por domínio. Controller recebe dados validados
  e chama Service. Service aplica regras e acessa o banco pelo PrismaService
  injetado. Controller nunca consulta Prisma. Module conecta providers, sem
  lógica de negócio. Modelos ORM não são contratos HTTP.
- **Entrada — ID7:** DTOs de classe com `class-validator` e `class-transformer`.
  ValidationPipe global com `whitelist: true`, `forbidNonWhitelisted: true` e
  transformação explícita segundo os tipos. Mapear campos permitidos antes de
  persistir; papel e concessão de acesso são determinados pelo servidor.
- **Autenticação — ID9:** JWT com `@nestjs/jwt`. O `AppModule` registra
  `AuthSessionGuard` como `APP_GUARD`, então toda rota de controller NestJS
  exige sessão válida por padrão. Cada operação pública declara
  `@PublicRoute()` no próprio método. Para operações restritas por papel,
  `@RequireRole()` é avaliado pelo guard com o papel atual carregado do servidor.
  Os serviços aplicam as regras de propriedade, confirmação de e-mail e acesso
  quando exigidas pela operação.
- **Privacidade — RNF01:** consultas de histórico e acompanhamento delimitadas
  pelo proprietário autenticado, nunca por um proprietário informado pelo cliente.
  ADMIN não possui acesso universal: não consulta prospecção privada.
- **Sessão — US03:** o JWT identifica a conta (`sub`) e a sessão (`sid`).
  A API o entrega em cookie `HttpOnly` restrito ao host, com `SameSite=Lax`,
  caminho `/` e `Secure` quando a requisição ou a origem web usa HTTPS.
  O prazo de oito horas é fixado na entrada. A cada acesso privado, o guard
  verifica o JWT e consulta a sessão persistida para conferir validade,
  revogação e conta ativa. Cookies ausentes ou inválidos resultam em HTTP 401
  antes da execução do controller. Os POSTs de entrada e saída conferem a
  origem web configurada.
- **Senhas e tokens:** guardar hashes, sem texto original. Proposta técnica para
  ratificação na leitura: `node:crypto`, com `scrypt` e salt para senhas, geração
  aleatória e hash para confirmação, evitando biblioteca extra. Parâmetros e
  testes pertencem às specs US01/US02.
- **Respostas — ID10:** interceptor global com `data` no sucesso e metadados
  quando necessários; preservar respostas sem corpo. Exception Filter global
  com `statusCode`, `code`, `message` e detalhes seguros de validação. Preservar
  status HTTP, sem expor stack, SQL ou segredos. Lista vazia é sucesso; falha
  no provedor é erro. Formato proposto para ratificação na leitura integral.
- **Configuração — ID17:** ConfigModule lê o ambiente e valida variáveis
  obrigatórias no início. `.env` ignorado pelo Git; exemplos com valores vazios.
  CI/produção injetam segredos pela plataforma. Variáveis `VITE_*` são públicas.
- **Geoapify:** adaptador em `integrations/geoapify`, chave apenas no backend.
  Normalizar para o modelo interno, guardar apenas campos necessários e cumprir
  atribuição Geoapify/OpenStreetMap e obrigações ODbL aplicáveis. Não armazenar
  resposta bruta completa. Classificação de URLs pertence à spec US04: rede
  social não comprova site próprio; campo ausente não comprova inexistência.
- **Pagamento — ID20/ID21:** adaptador em `integrations/mercado-pago`. Pedido e
  preço definidos no servidor. Verificar assinatura do webhook e consultar o
  pagamento autenticado no provedor; conferir pedido, valor, moeda e recebedor.
  Transação e controle atômico por pedido impedem dupla concessão, inclusive em
  concorrência e múltiplas tentativas. A resposta autenticada da cobrança ou a
  consulta ao gateway após webhook assinado fundamenta a mudança de status.
  Usar cartão de teste. Os dados do cartão são tratados pelo formulário do
  gateway. A renovação é manual.
- **E-mail:** adaptador em `integrations/resend`; confirmação de uso único
  associada ao endereço confirmado. Remetente com domínio verificado em produção.
  Testes simulam os provedores, sem mensagens, consultas ou cobranças reais.
- **Qualidade — ID11/ID12/ID18:** TDD; testar sucesso, erro, isolamento entre
  contas e idempotência. Integração com banco de testes separado. Futuro CI
  GitHub Actions executará testes, tipos e lint antes do merge; sem criar pipeline
  nesta atividade.

Referências: [validação](https://docs.nestjs.com/techniques/validation),
[autenticação](https://docs.nestjs.com/security/authentication),
[autorização](https://docs.nestjs.com/security/authorization),
[interceptors](https://docs.nestjs.com/interceptors),
[filters](https://docs.nestjs.com/exception-filters),
[Geoapify: armazenamento](https://www.geoapify.com/places-api/),
[Geoapify: termos](https://www.geoapify.com/terms-and-conditions/),
[Card Payment Brick](https://www.mercadopago.com.br/developers/pt/docs/checkout-bricks/card-payment-brick/introduction),
[envio do pagamento](https://www.mercadopago.com.br/developers/pt/docs/checkout-bricks/card-payment-brick/payment-submission),
[Resend](https://resend.com/docs/send-with-nodejs).

### 🌐 2.2. O contrato da API

Swagger/OpenAPI gerado do código com `@nestjs/swagger`, servido pela API em
`/docs`, documento JSON vivo em `/docs-json`. Serviços do frontend derivam seus
contratos dessa fonte e adaptam tipos externos para os modelos das telas.
O Swagger é registrado fora das rotas dos controllers e pode ser consultado
sem sessão. As operações protegidas de sessão e administração documentam o
cookie `radar_session`. Na demonstração local, com o frontend e a API no
mesmo hostname, o navegador envia o cookie emitido no login ao executar
`GET /admin/access` em `/docs/`. Para uma sessão de desenvolvedor, a resposta
é HTTP 403. Não manter tabela manual de endpoints nem commitar `swagger.json`.

Referência: [OpenAPI no NestJS](https://docs.nestjs.com/openapi/introduction).

### 🧪 2.3. Comandos de qualidade previstos

Executados da raiz após o setup, localmente e no CI:

| Verificação | Comando |
| :--- | :--- |
| Testes API | `npm run test -w apps/api` |
| Testes HTTP/banco API | `npm run test:e2e -w apps/api` |
| Testes web | `npm run test -w apps/web` |
| Lint API | `npm run lint -w apps/api` |
| Lint web | `npm run lint -w apps/web` |
| Tipos API | `npm run typecheck -w apps/api` |
| Tipos web | `npm run typecheck -w apps/web` |

Scripts `test` usam `vitest run`, sem watch. `test:e2e` seleciona testes HTTP/banco;
quando houver acesso a dados, usará DATABASE_URL de testes. O teste de demonstração
do setup não acessa banco. Lint sem `--fix`; tipos com `tsc --noEmit` na API e
`vue-tsc --build --noEmit` no web, cobrindo as referências de configuração e testes.
Na raiz, `npm test` encadeia os três comandos
de testes; `npm run lint`, os dois de lint; `npm run typecheck`, os dois de tipos,
sempre interrompendo na falha.

Na raiz, `start` executa `npm run start -w apps/api`, `api` executa
`npm run start:dev -w apps/api` e `web` executa `npm run dev -w apps/web`.
`build` encadeia `npm run build -w apps/api` e `npm run build -w apps/web`.

## 🗂️ 3. Estrutura do Repositório (Monorepo)

Cada app tem seu `package.json`; a raiz declara `"workspaces": ["apps/*"]`
e os scripts de orquestração com `-w`. Um único `package-lock.json`, na raiz,
registra as dependências de ambos. `npm install` na raiz instala todo o monorepo.
Somente npm, sem Nx ou Turborepo neste estágio, e sem `.git` dentro dos apps.

Arquivos do setup: `package.json` e `package-lock.json` na raiz, `.gitignore`,
`.gitattributes`, `docker-compose.yml` e `specs/README.md`.
Na API, `prisma.config.ts`, `prisma/schema.prisma`, `.env.example`,
`vitest.config.ts`, `vitest.config.e2e.ts`, `.oxlintrc.json` e `.prettierrc`.
O Prisma 7.10.1 gera `prisma7.config.ts`; o setup ajusta o nome para
`prisma.config.ts`, reconhecido pela CLI e exigido na atividade. As skills
adicionais instaladas pelo `prisma init` não fazem parte deste monorepo.
No web, configurações Vite/Vitest, ESLint/oxlint, TypeScript, `.editorconfig`
e sugestões de extensões em `.vscode/extensions.json`, conforme o gerador.
Arquivos e componentes de demonstração permanecem até as primeiras histórias;
não representam telas ou entidades do produto.

```text
.
├── .agents/                     # regras, workflows e subagentes existentes
├── .github/                     # templates e workflows
├── AGENTS.md                    # aponta às regras; não reescrever
├── README.md
├── docs/
├── specs/                       # spec e plano de cada história
└── apps/
    ├── api/
    │   ├── package.json
    │   ├── prisma/              # schema e migrations, pelas histórias
    │   ├── src/
    │   │   ├── common/          # guards, decorators, interceptor e filter
    │   │   ├── config/          # ambiente
    │   │   ├── database/        # PrismaModule e PrismaService
    │   │   ├── integrations/    # Geoapify, Mercado Pago e Resend
    │   │   └── modules/         # controller, service, module e dto por domínio
    │   └── test/                # testes HTTP/banco
    └── web/
        ├── package.json
        └── src/
            ├── app/             # inicialização e router
            ├── features/        # páginas, componentes, composables e serviços por domínio
            └── shared/          # HTTP, tipos, componentes e estilos/tokens comuns
```

Árvore de destino, sem criar pastas vazias. Setup gera somente a fundação;
entidades, domínios e migrations entram por histórias com spec aprovada.
Testes unitários próximos do arquivo testado.

## 🏗️ 4. Arquitetura Frontend

Composition API, `<script setup lang="ts">`, `ref`/`computed`, props e emits
tipados. Páginas separadas de componentes reutilizáveis. Vue Router com imports
dinâmicos por rota; rotas concretas nas specs. CSS puro traduz os tokens de
`docs/design-tokens.md` em variáveis. Dados e código em inglês; UI em português.

Dependência: página/componente → composable → serviço da feature → cliente HTTP
compartilhado → API. Componentes não chamam `fetch`. O cliente usa `fetch` nativo
e centraliza autenticação e erros; serviços adaptam contratos. Mudança da
representação externa se resolve nessa camada; mudança visível de comportamento
pode exigir ajuste de tela.

Estado da UI separado dos dados do servidor. Composables representam carregando,
erro, vazio e sucesso, evitando reenvio pendente. Sem biblioteca extra de estado
ou HTTP. Restrições visuais não substituem autorização no backend.

Referências: [Composition API](https://vuejs.org/guide/introduction),
[composables](https://vuejs.org/guide/reusability/composables.html),
[lazy loading](https://router.vuejs.org/guide/advanced/lazy-loading.html).

## 🗄️ 5. Arquitetura de Dados

### 📖 5.1. Glossário Técnico (Mapeamento)

Tabelas no plural em `snake_case`; modelos Prisma singulares em PascalCase com
`@@map`. Atributos e colunas em camelCase. IDs internos UUID; IDs externos strings
separadas. Datas em UTC. Valores monetários Decimal, nunca ponto flutuante; moeda
explícita na cobrança. Campos opcionais anuláveis. Enumerações detalhadas nas specs.

| Termo PRD | Modelo Prisma / tabela | Atributos principais |
| :--- | :--- | :--- |
| Desenvolvedor e administrador (usuário) | `User` / `users` | `id`, `name`, `email`, `passwordHash`, `phone`, `role`, `isActive`, `emailVerifiedAt`, `demoUsedAt`, `accessExpiresAt` |
| Confirmação de e-mail | `EmailVerification` / `email_verifications` | `id`, `userId`, `email`, `tokenHash`, `expiresAt`, `usedAt` |
| Sessão de autenticação | `AuthSession` / `auth_sessions` | `id`, `userId`, `expiresAt`, `revokedAt` |
| Estabelecimento | `Establishment` / `establishments` | `id`, `source`, `sourceId`, `name`, `address`, `city`, `state`, `phone`, `websiteUrl`, `sourceUpdatedAt` |
| Histórico de resultados | `SearchResult` / `search_results` | `id`, `userId`, `establishmentId`, `firstSeenAt`, `lastSeenAt`, `isDismissed` |
| Acompanhamento | `FollowUp` / `follow_ups` | `id`, `searchResultId`, `status`, `projectAmount` |
| Pedido | `Order` / `orders` | `id`, `userId`, `amount`, `currency`, `status`, `createdAt`, `accessGrantedAt` |
| Pagamento | `Payment` / `payments` | `id`, `orderId`, `submissionId`, `provider`, `providerPaymentId`, `amount`, `currency`, `status`, `createdAt`, `confirmedAt`, `dispatchExpiresAt` |

`sourceUpdatedAt` é a data de atualização da cópia local, sem prometer verificação
real do negócio. Dados públicos de estabelecimento podem ser compartilhados;
histórico, desinteresse, status e valor são privados por usuário.

Termos sem tabela própria:

- **Possível cliente:** classificação de estabelecimento segundo a fonte.
- **Sem interesse:** `isDismissed` no histórico privado.
- **Demonstração:** consumo em `users.demoUsedAt`.
- **Plano de acesso:** produto único; validade em `accessExpiresAt` e concessão
  rastreada no pedido. Sem catálogo de planos ou assinatura recorrente.
- **Busca:** operação, sem guardar cada requisição; histórico preserva os negócios
  apresentados, sem duplicá-los por usuário.
- **Projeto aceito/finalizado:** status e valor no acompanhamento; não é pedido
  nem pagamento do Radar Local. Sem entidade de proposta ou projeto separado.

### 📊 5.2. Diagrama ER (Mermaid)

```mermaid
erDiagram
    users ||--o{ email_verifications : possui
    users ||--o{ auth_sessions : possui
    users ||--o{ search_results : possui
    establishments ||--o{ search_results : aparece
    search_results ||--o| follow_ups : origina
    users ||--o{ orders : contrata
    orders ||--o{ payments : registra

    users {
        uuid id PK
        string name
        string email UK
        string passwordHash
        string phone
        string role
        boolean isActive
        datetime emailVerifiedAt
        datetime demoUsedAt
        datetime accessExpiresAt
    }
    email_verifications {
        uuid id PK
        uuid userId FK
        string email
        string tokenHash UK
        datetime expiresAt
        datetime usedAt
    }
    auth_sessions {
        uuid id PK
        uuid userId FK
        datetime expiresAt
        datetime revokedAt
    }
    establishments {
        uuid id PK
        string source
        string sourceId
        string name
        string address
        string city
        string state
        string phone
        string websiteUrl
        datetime sourceUpdatedAt
    }
    search_results {
        uuid id PK
        uuid userId FK
        uuid establishmentId FK
        datetime firstSeenAt
        datetime lastSeenAt
        boolean isDismissed
    }
    follow_ups {
        uuid id PK
        uuid searchResultId FK,UK
        string status
        decimal projectAmount
    }
    orders {
        uuid id PK
        uuid userId FK
        decimal amount
        string currency
        string status
        datetime createdAt
        datetime accessGrantedAt
    }
    payments {
        uuid id PK
        uuid orderId FK
        uuid submissionId
        string provider
        string providerPaymentId
        decimal amount
        string currency
        string status
        datetime createdAt
        datetime confirmedAt
        datetime dispatchExpiresAt
    }
```

Cada usuário pode ter várias sessões. Uma entrada bem-sucedida cria uma sessão
com identificador aleatório e prazo fixo em `expiresAt`. A sessão perde a
validade no vencimento ou quando `revokedAt` é preenchido. O logout revoga
só a sessão identificada pelo cookie. A operação interna de desativação
atualiza `User.isActive` e revoga as sessões da conta na mesma transação.
O login revalida a conta ativa sob bloqueio da mesma linha antes de criar
a sessão. Reativar a conta permite uma nova entrada e mantém a revogação
das sessões anteriores. A exclusão do usuário remove suas sessões em cascata.

Unicidades compostas: `establishments(source, sourceId)`,
`search_results(userId, establishmentId)` e `payments(provider, providerPaymentId)`
quando existir ID externo. Um acompanhamento por resultado no histórico; o
proprietário vem desse vínculo, sem duplicá-lo. Cada pedido aceita várias
cobranças/tentativas, mas concede acesso uma vez. Usar `accessGrantedAt` com
transação e atualização condicional; unicidade do pagamento sozinha não basta.

#### Estados do pedido e da tentativa na US08

```mermaid
stateDiagram-v2
    [*] --> OPEN
    OPEN --> OPEN: tentativa pendente ou recusada
    OPEN --> PAID: aprovação autenticada e correlacionada
    PAID --> [*]
```

A tentativa nasce `PENDING`. O gateway pode informar `REJECTED` ou
`APPROVED`. Uma recusa confirmada permite abrir outra tentativa no mesmo
pedido. Uma aprovação autenticada pode resolver uma tentativa anteriormente
registrada como recusada. Um aviso pendente preserva o estado já registrado.
Uma tentativa `APPROVED` permanece aprovada, e um pedido `PAID` permanece pago
mesmo com resultados antigos, repetidos ou de outra tentativa do pedido.

A abertura retoma o pedido `OPEN` da conta, protegido por índice único parcial.
O cabeçalho `Idempotency-Key` identifica o envio por pedido em `submissionId`,
e o ID local da tentativa é usado como `X-Idempotency-Key` no Mercado Pago.
`dispatchExpiresAt` reserva o envio durante a chamada externa e permite
retomá-lo após falha de comunicação, sem abrir outra tentativa enquanto houver
um resultado pendente. O token do cartão e o documento ficam fora do banco.

Na consulta de um pedido aberto com uma tentativa pendente, `pendingSubmission`
informa o identificador do envio e seu estado. `LOCAL` indica que a tentativa
pode ser retomada, `DISPATCHING` indica que a reserva de envio está em vigor e
`AT_GATEWAY` indica que o pagamento já tem um identificador no provedor. Uma
tentativa antiga pode ter o identificador de envio nulo.

Na retomada, o checkout consulta um pedido aberto diretamente pelo ID salvo.
Se o ID estiver ausente, não for encontrado ou apontar para um pedido pago,
`GET /checkout/orders/latest` recupera o pedido mais recente da conta
autenticada, inclusive se estiver pago.
A consulta usa o mesmo formato do pedido consultado por ID e retorna
`{"data": null}` para uma conta sem pedidos. Ao voltar após o login, o checkout
usa essa consulta para exibir o resultado e a validade mesmo quando o
armazenamento local falhou. Se a consulta mais recente falhar temporariamente,
a tela preserva uma confirmação de pagamento já recebida para a mesma conta e
oferece repetir a consulta. Abrir outra renovação após um pedido pago exige uma
ação na tela.

O checkout guarda a chave por aba antes de fazer o primeiro envio. Ao recarregar,
uma tentativa `LOCAL` pode ser reenviada com a chave devolvida pela API, mesmo
quando o navegador não consegue gravá-la. O formulário gera um novo token se
precisar ser preenchido outra vez. O token e o documento não são persistidos no
navegador. O parâmetro opcional `resumeAfter` leva o ID da última tentativa
conhecida ou `none` se a consulta anterior não encontrou tentativa. Ao criar uma
tentativa, o serviço compara essa informação com a tentativa mais recente sob
bloqueio e responde `409` se o pedido tiver avançado. Uma chave que já identifica
uma tentativa é tratada como reenvio.

A tela usa o resultado confirmado na resposta da cobrança mesmo quando a
consulta seguinte falha. A validade atualizada é exibida após a consulta do
pedido.

A resposta autenticada da cobrança ou a consulta autenticada após validar a
assinatura do webhook fornece a aprovação. Pedido, tentativa, valor, moeda e
recebedor são conferidos antes de confirmar. A transação bloqueia a conta e o
pedido nessa ordem. Na primeira aprovação válida, grava o pagamento, marca o
pedido como pago e atualiza a validade em 30 dias a partir da maior data entre
a validade anterior e o instante da confirmação. O campo `accessGrantedAt`
impede outra concessão para o mesmo pedido.

### 🌍 5.3. O banco por ambiente

| Ambiente | Onde roda | Como conecta |
| :--- | :--- | :--- |
| Local | PostgreSQL 16.x em Docker; banco de testes separado | `DATABASE_URL` e `DIRECT_URL` no `.env` apontam para o mesmo banco local. Os testes usam `TEST_DATABASE_URL` para a API e para as migrations da suíte. |
| CI | PostgreSQL 16.x em container no GitHub Actions | `DATABASE_URL`, `DIRECT_URL` e `TEST_DATABASE_URL` apontam para o banco efêmero criado pelo workflow. |
| Produção | Banco `appdb` em PostgreSQL 16 no Neon, AWS São Paulo (`aws-sa-east-1`) | A API no Render (Virgínia) usa `DATABASE_URL` com pooler. O Prisma CLI usa `DIRECT_URL` para migrations. As duas credenciais ficam nas variáveis de ambiente da API no Render. |

O build da API aplica as migrations versionadas com `prisma migrate deploy`.

No setup, `docker-compose.yml` usa `postgres:16`, volume persistente e publicação
somente em `127.0.0.1:5433`, pois a porta 5432 já está ocupada por outro projeto.
O `.env` da API acompanha a porta 5433. As migrations criam o schema do projeto
em um banco vazio.

Referências: [Neon: versões](https://neon.com/docs/reference/compatibility),
[regiões](https://neon.com/docs/introduction/regions).

### 5.4. Integrações e decisões pendentes

Geoapify escolhida após amostra do aluno em Guarapuava–PR: 20 resultados, dez
telefones e dois campos de site, um Instagram. Comprova retorno local, sem
comprovar cobertura completa ou atualização. PRD ajustado com aprovação do aluno;
link de navegação ao Google Maps não o torna fonte dos dados.

Variáveis previstas, sem valores: `DATABASE_URL`, `DIRECT_URL`,
`JWT_SECRET`, `GEOAPIFY_API_KEY`, `PAGAMENTO_ACCESS_TOKEN`,
`PAGAMENTO_PUBLIC_KEY`, `PAGAMENTO_WEBHOOK_SECRET`, `RESEND_API_KEY`,
`EMAIL_FROM`, `WEB_URL`, `CORS_ORIGIN` e `VITE_API_URL`. A API fornece a
chave pública do pagamento ao frontend. O Access Token e o segredo do webhook
ficam no backend.

| Decisão adiada | Quando resolver |
| :--- | :--- |
| Preço comercial, cotas, unidade de consumo e efeitos de filtros/falhas | PRD §9, antes da oferta comercial e nas histórias que aplicam as cotas. A US08 usa R$ 9,90 em sandbox. |
| Suporte operacional para confirmação ausente | Antes da oferta comercial. Na US08 o pedido em análise pode ser consultado e não expira automaticamente. |
| Redefinição administrativa de senha | PRD §9, antes da gestão de usuários |
| Domínio remetente e DNS no Resend | Antes do envio para usuários reais; domínio de teste tem destinatários restritos |
| Hospedagem da API e web | Deploy; avaliar proximidade do banco Neon |

Detalhes auxiliares propostos neste documento precisam de ratificação na leitura
integral. Qualquer mudança de stack ou entidades exige atualização explícita aqui.

## 🗺️ 6. Mapa de Domínios

| Domínio | Módulo (pasta) | Guard | Dados (repository) | US |
| :--- | :--- | :--- | :--- | :--- |
| Cadastro de desenvolvedor | `AuthModule` (`apps/api/src/modules/auth/`) | Rota pública | `PrismaService` (`User`, `EmailVerification`) | US01 |
| Confirmação e reenvio de e-mail | `AuthModule` (`apps/api/src/modules/auth/`) | Rotas públicas | `PrismaService` (`User`, `EmailVerification`), adaptador Resend | US02 |
| Entrada e saída | `AuthModule` (`apps/api/src/modules/auth/`) | `@PublicRoute()`, com validação de origem | `PrismaService` (`User`, `AuthSession`) | US03 |
| Consulta da sessão atual e de sessão própria | `AuthModule` (`apps/api/src/modules/auth/`) | `AuthSessionGuard` global. A consulta por ID exige propriedade no serviço | `PrismaService` (`User`, `AuthSession`) | US03 |
| Gestão das próprias sessões | `AuthModule` (`apps/api/src/modules/auth/`) | `AuthSessionGuard` global. O serviço filtra pela conta autenticada e as mutações validam a origem web | `PrismaService` (`AuthSession`) | US11 |
| Verificação de acesso administrativo | `AuthModule` (`apps/api/src/modules/auth/`) | `AuthSessionGuard` global com `@RequireRole(Role.ADMIN)` | `PrismaService` (`User`, `AuthSession`) | US03 |
| Checkout e situação do pedido | `PaymentsModule` (`apps/api/src/modules/payments/`) | Sessão de desenvolvedor e propriedade do pedido. Mutações validam a origem web. | `PrismaService` (`Order`, `Payment`, `User`), adaptador Mercado Pago | US08 |
| Confirmação por webhook | `PaymentsModule` (`apps/api/src/modules/payments/`) | `@PublicRoute()` com validação da assinatura antes da consulta ao gateway | `PrismaService` (`Order`, `Payment`, `User`), adaptador Mercado Pago | US08 |

A confirmação grava `User.emailVerifiedAt` e `EmailVerification.usedAt` na
mesma transação. Confirmação e reenvio usam a mesma trava por conta. O reenvio
registra o novo link antes de chamar o Resend, fora da transação, e responde
com o mesmo resultado público aos pedidos com endereço válido.

`SearchEmailEligibilityService`, exportado pelo `AuthModule`, consulta
`User.emailVerifiedAt` para recusar buscas de contas pendentes. A US04 ligará
essa verificação à busca antes das demais condições de acesso e de qualquer
consumo da demonstração.

`POST /auth/login` inicia a sessão e responde com o perfil mínimo. As recusas
por e-mail inexistente, senha incorreta ou conta desativada usam o mesmo
`401`. `GET /auth/session` consulta o perfil autenticado. `POST /auth/logout`
revoga a sessão atual e responde `204` com a instrução para expirar o cookie,
inclusive quando o pedido é repetido após perder a primeira resposta.
As respostas de sessão usam `Cache-Control: no-store`.

O controller raiz libera `GET /`. No `AuthModule`, cadastro, confirmação,
reenvio, entrada e saída declaram `@PublicRoute()`. Na saída, uma origem
permitida recebe HTTP 204 e a instrução para limpar o cookie mesmo quando
ele estiver ausente, inválido ou expirado.

`GET /auth/sessions/:id` consulta pelo UUID recebido e pelo ID da conta
autenticada. Devolve apenas `id` e `expiresAt` de uma sessão ativa da própria
conta. UUID malformado retorna HTTP 400. Sessões inexistentes, expiradas,
revogadas ou de outra conta retornam o mesmo HTTP 404 para os dois papéis.

Na US11, o guard fornece ao controller o ID da sessão autenticada. A listagem
inclui o ID da conta, a validade, o estado de cada sessão e a indicação da
sessão atual. A API usa a conta autenticada para delimitar as consultas e as
alterações. Revogar outra sessão ativa e remover uma sessão encerrada são
operações sobre os registros de `AuthSession` existentes. A revogação repetida
preserva a data original e a remoção repetida recebe o mesmo 404 de uma sessão
inexistente.

`GET /admin/access` exige sessão válida e papel atual `ADMIN`. A API retorna
HTTP 204 sem corpo para administrador, HTTP 403 para desenvolvedor com
sessão válida e HTTP 401 quando a sessão é ausente ou inválida. Os três
status constam no Swagger.

No Vue, `/entrar` abre a sessão e o roteador consulta a API antes de mostrar
`/area-privada`. A área aberta revalida a sessão ao recuperar o foco e
encaminha ao login ao receber `401`. Quando a saída fica sem confirmação,
a tela oculta o perfil e permite repetir o logout. A US09 integrará a
operação interna de desativação à gestão administrativa.

A gestão só exibe a lista quando a conta da resposta corresponde ao perfil
confirmado. Se a resposta de uma revogação ou remoção se perder, o usuário pode
consultar a lista novamente. Quando uma dessas ações recebe HTTP 401, a página
revalida a sessão atual e encaminha ao login se essa verificação confirmar que
ela é inválida. Isso preserva um novo login válido feito em outra aba.

## 📅 7. Histórico

Reservado para evolução após esta atividade.

| Data | Versão | O que mudou |
| :--- | :--- | :--- |
