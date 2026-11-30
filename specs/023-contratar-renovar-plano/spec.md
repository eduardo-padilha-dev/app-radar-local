---
issue: 23
status: rascunho
---

# US08 — Contratar e renovar o plano de acesso

## O problema

O desenvolvedor precisa contratar ou renovar o acesso de 30 dias ao Radar Local. Se o pagamento for recusado, ficar em análise ou a página for fechada, ele precisa descobrir o que aconteceu com o pedido antes de tentar pagar de novo. Uma confirmação repetida também precisa preservar a validade correta do plano.

## A história

**Como** desenvolvedor, **eu quero** pagar pelo plano de 30 dias **para que** eu
possa utilizar as buscas e o acompanhamento do Radar Local.

## Critérios de aceite

- [ ] **CA1 — Dado** um desenvolvedor autenticado que escolheu contratar ou renovar, **quando** iniciar o checkout em sandbox, **então** o servidor registrará um pedido de R$ 9,90 em BRL ou retomará o pedido em aberto da conta, inclusive se o início for solicitado duas vezes. O valor persistido no pedido será a fonte da cobrança. Qualquer valor devolvido pelo formulário será ignorado. Um pedido pago permanece no histórico e uma próxima renovação deliberada pode abrir outro pedido.
- [ ] **CA2 — Dado** um pedido registrado, **quando** alguém tentar consultar ou pagar esse pedido no fluxo de contratação, **então** somente o desenvolvedor autenticado dono do pedido poderá fazê-lo. A falta de sessão válida devolverá `401`. Uma conta diferente será recusada sem receber os dados do pedido e sem criar pagamento.
- [ ] **CA3 — Dado** um pedido que aceita pagamento, **quando** o dono enviar os dados pelo Card Payment Brick do Mercado Pago, **então** o servidor criará um pagamento vinculado ao pedido antes de solicitar a cobrança em uma parcela pela API de Pagamentos. O formulário trata número, validade e código de segurança do cartão. O backend usa o token, a bandeira e a identificação devolvidos pelo formulário, o e-mail da conta autenticada e o valor do pedido. A tela obtém a chave pública pela API. A cobrança usa o ID do pedido como referência externa e o ID da tentativa como chave de idempotência. O ID retornado pelo gateway é registrado no pagamento.
- [ ] **CA4 — Dado** um envio de pagamento em andamento ou com resposta perdida, **quando** a pessoa clicar novamente, a rede repetir a requisição ou a página reenviar a mesma tentativa, **então** o sistema reutilizará a tentativa e sua chave de idempotência, sem duplicar a cobrança. Enquanto o resultado for desconhecido, o pedido continuará consultável, sem conceder dias nem abrir outra tentativa. Uma falha de comunicação por si só não será tratada como recusa.
- [ ] **CA5 — Dado** um pagamento recusado pelo gateway, **quando** o dono consultar o pedido, **então** verá a recusa e poderá tentar novamente no mesmo pedido. A nova tentativa terá registro e chave próprios. A tentativa recusada não concede dias.
- [ ] **CA6 — Dado** um pedido registrado, **quando** a pessoa fechar a aba, perder a conexão ou voltar com a sessão expirada, **então** o pedido será preservado e a consulta será retomada no mesmo pedido após o login. Se o pagamento continuar em análise ou sem confirmação, a tela mostrará essa situação, sem nova tentativa, expiração local automática ou alteração da validade anterior. A confirmação do gateway poderá ser processada mesmo com a pessoa desconectada.
- [ ] **CA7 — Dado** um aviso do Mercado Pago, **quando** ele chegar ao webhook público, **então** a assinatura será validada antes de consultar o gateway ou alterar registros. Assinatura inválida devolverá `401`, sem alterar o pedido, o pagamento ou a validade. Para um aviso válido de pagamento, o servidor consultará o pagamento no gateway e usará essa resposta para conferir a referência do pedido, o valor, a moeda e o recebedor. Uma associação divergente não concede acesso. O corpo do aviso serve para identificar a notificação, sem decidir o resultado.
- [ ] **CA8 — Dado** um pagamento aprovado e conferido pelo servidor, pela resposta da cobrança ou pela consulta após webhook válido, **quando** o pedido for confirmado pela primeira vez, **então** a situação do pagamento, o estado pago do pedido e a concessão dos 30 dias serão gravados na mesma transação. Para plano ainda válido, os 30 dias serão acrescentados à validade atual. Para plano vencido ou primeira contratação, a contagem começará na confirmação. A tela exibirá a situação registrada e a nova validade.
- [ ] **CA9 — Dado** um pedido já pago, **quando** chegarem a resposta e o webhook da mesma cobrança, avisos repetidos ou simultâneos, ou um aviso antigo de pagamento em análise ou recusado, **então** o pedido permanecerá pago, o banco terá um único registro por identificador de pagamento do gateway e o pedido concederá dias apenas uma vez. O controle da concessão será por pedido, inclusive se mais de uma tentativa estiver registrada.
- [ ] **CA10 — Dado** o fluxo em sandbox, **quando** a integração for validada, **então** a demonstração com cartão de teste distinguirá aprovado, recusado e em análise. A suíte no CI usará um dublê do gateway e cobrirá assinatura válida e inválida, confirmação de pendente, repetição e aviso fora de ordem, com verificação dos efeitos no banco. O webhook real será demonstrado pelo túnel ou, se o túnel não funcionar, pelo endereço publicado na Atividade 15. A configuração de exemplo listará as três variáveis do Mercado Pago, com os valores fornecidos pelo ambiente.

## Fora de escopo

- Cobrança real, preço comercial, Pix, parcelamento, renovação automática e fluxo de estorno.
- Expiração automática de pedido em análise e fluxo de suporte comercial.
- Cotas e aplicação das regras de vencimento às buscas e aos acompanhamentos (US04 e US06).
- Consulta administrativa de contratações e validade (US10, issue #6).

## Abandono no meio

Fechar a aba ou perder a conexão preserva o pedido. Ao voltar para contratar ou renovar, o desenvolvedor retoma o pedido em aberto. Se a sessão venceu, ele entra novamente e recupera o mesmo pedido (CA1, CA2 e CA6).

Se a conexão cair durante o envio, o resultado pode chegar depois. Uma repetição reutiliza a tentativa. Enquanto não houver confirmação, a tela informa a situação e a validade anterior continua valendo. Uma recusa confirmada libera nova tentativa no mesmo pedido (CA4, CA5 e CA6).

A confirmação válida pode chegar depois que a pessoa saiu. Ao voltar, ela vê o resultado registrado pelo servidor e, quando aprovado, a validade já atualizada uma única vez (CA6, CA8 e CA9).

## Assume que

| Premissa | Issue que fecha |
| --- | --- |

## Depende de

- [#4 — Entrar e sair da conta](https://github.com/eduardo-padilha-dev/app-radar-local/issues/4), já mesclada na `main`, para identificar a sessão e o dono do pedido.

## Dúvidas em aberto

| # | Dúvida | Quem responde |
| --- | --- | --- |
