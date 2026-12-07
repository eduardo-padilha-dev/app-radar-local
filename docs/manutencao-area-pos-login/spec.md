---
status: aprovada
---

# Manutenção da área pós-login e das rotas web

## O problema

O painel pós-login perde a identidade visual do login. Checkout, sessões e saída aparecem sem uma hierarquia clara. As URLs mesclam português e inglês.

## A história

Como usuário do Radar Local, quero entender o que posso fazer ao entrar e continuar acessando os links que já recebi.

## Critérios de aceite

- [ ] **CA1 — Painel.** Em desktop e celular, a área autenticada usa marca, tipografia, espaçamento e controles coerentes com o login. O cabeçalho identifica a área e a conta. Desenvolvedores podem acessar o checkout. Sessões e saída têm posições identificáveis para ambos os perfis.
- [ ] **CA2 — Estados.** Carregamento, lista vazia, falha com tentativa de recuperação e ações de sessão têm feedback claro. Sessão expirada leva ao login e falha ao sair permite tentar novamente.
- [ ] **CA3 — Endereços.** A raiz leva a `/login`. Cadastro, confirmação, painel e checkout usam `/register`, `/verify-email`, `/dashboard` e `/dashboard/checkout`. Os endereços antigos redirecionam preservando parâmetros e fragmentos, incluindo token de confirmação e retomada do checkout. Novos e-mails usam a URL em inglês. Os endereços diretos aplicam as permissões de sessão e perfil.

## Fora de escopo

- Novas funcionalidades de prospecção, mudanças no contrato da API e tradução da interface.

## Abandono no meio

Falhas de rede e expiração da sessão são cobertas pelo CA2. A retomada do checkout e os links antigos de confirmação são cobertos pelo CA3.

## Assume que

O ponto de partida é o fluxo existente na branch principal.

## Dúvidas em aberto

| # | Dúvida | Quem responde |
| --- | --- | --- |
