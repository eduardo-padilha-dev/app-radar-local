# Parecer de Código — Tarefa 1

**Veredito:** APONTAMENTOS

## Apontamentos (bloqueiam)

1. **O teste do CA1a exige uma segunda listagem após confirmar a conta** — `apps/web/src/features/auth/PrivateAreaPage.spec.ts:127`
   
   Regra violada: `docs/architecture.md`, §2.1, ID11/ID12/ID18, orienta testar o sucesso e o isolamento entre contas. O roteiro de revisão reprova testes acoplados a detalhes de implementação.
   
   Prejuízo concreto: o teste exige uma sequência exata de chamadas e verifica que a lista continua oculta mesmo após o perfil de B ser confirmado. Uma refatoração que guarde a lista já recebida de B e a exiba apenas após confirmar o perfil de B satisfaz o CA1a, mas falha nesse teste. O cenário deve controlar a confirmação e verificar o conteúdo visível antes e depois dela.

2. **O teste HTTP exige a ordenação interna da consulta** — `apps/api/test/auth-session.e2e-spec.ts:229`
   
   Regra violada: `docs/architecture.md`, §§2.1 e 2.2, orienta testar o isolamento entre contas e define o OpenAPI como fonte do contrato HTTP. A ordenação por vencimento e UUID está na implementação e o contrato da rota não a declara.
   
   Prejuízo concreto: a igualdade posicional faz o teste falhar se a API devolver as mesmas sessões, com todos os campos corretos, em outra ordem. Comparar os itens por ID preserva a cobertura da propriedade, dos estados, dos prazos e da inversão da sessão atual.

## Sugestões (não bloqueiam)

- No teste de renderização, verificar também o texto visível de pelo menos um prazo. A asserção atual sobre `datetime` passaria mesmo se o elemento `<time>` estivesse vazio.

## Observações fora do escopo deste diff

- Nenhuma.

Verificação em WSL — passaram os 35 testes HTTP com PostgreSQL e os 16 testes Vue da área privada.
