# Planos e assinaturas

> **Status: Implementado, aguardando configuração.** Código, testes e migration (`20261111120000_plans_billing`) prontos em 11/11/2026. Para cobrar de verdade faltam a conta no Asaas, a chave da API, o token do webhook e o preço (ver "Configuração"). Sem eles as contas atuais funcionam normalmente, mas **aluno novo não passa do cadastro** (ver "Cadastro com pagamento").

## Planos

| Recurso | Gratuito | Premium (individual ou institucional) |
| --- | --- | --- |
| Correções de redação por IA | 2 por mês | 8 por mês |
| Simulados criados pelo aluno | 2 por mês | Ilimitados |
| Mensagens para a LuminIA (chat e "criar questão parecida") | 10 por dia | 100 por dia |
| Flashcards gerados por IA (texto ou PDF) | Não incluso | 20 gerações por mês |
| Caderno de Repertórios | Até 20 repertórios e 2 coleções | Ilimitado (ver [CADERNOS.md](CADERNOS.md)) |
| Caderno de Fórmulas | Até 20 fórmulas e 2 coleções | Ilimitado |

- Os períodos seguem o fuso de Brasília (o dia vira à meia-noite e o mês no dia 1º).
- Limites do Premium definidos em 30/12/2026 (antes: 30 correções, 200 mensagens e 60 gerações de flashcards).
- Contas de equipe (professor, coordenação, direção, admin) não pagam e têm tetos próprios (`STAFF_LIMITS`): 30 correções por mês, 200 mensagens por dia e 60 gerações de flashcards por mês.
- Aluno de instituição com licença ativa usa o plano institucional.
- Os valores ficam em `lumina-backend/src/plans/plan-limits.ts`; a tabela do app (`lumina-app/src/lib/plans.ts`) espelha esses números.

Simulados que contam: `POST /simulations` (só quando quem cria é aluno), `POST /simulations/enem` e `POST /simulations/adaptive/start`. O simulado da tarefa do cronograma não conta. Se a operação falhar depois de consumir o limite, o crédito volta.

## Cadastro com pagamento

Decidido em 28/12/2026: aluno novo só entra pagando ou por escola com licença. O teste grátis de 1 mês foi removido em 30/12/2026. O Gratuito não é mais oferecido no cadastro; ele continua valendo para as contas que já existiam e para quem deixa de ter Premium.

| Perfil | Etapas |
| --- | --- |
| Aluno | conta → e-mail → plano e pagamento → curso → vestibulares → universidade |
| Professor | conta → e-mail → matérias |
| Instituição | conta → e-mail → dados da instituição |

**Por enquanto, só alunos se inscrevem** (decisão de 28/12/2026). A API recusa professor e instituição no cadastro e na troca de perfil, e o app pergunta a ela o que mostrar.

- Professor não volta a se inscrever sozinho (ver "Professores"). Para reabrir a inscrição de instituições: `SIGNUP_OPEN_PROFILES=STUDENT,INSTITUTION` na API e reiniciar. A regra fica em `lumina-backend/src/signup/open-profiles.ts`. Os textos da página inicial (`Offer`, `Faq` e `Audience`) se ajustam à mão.
- Contas existentes entram normalmente.
- **Convites de escola não mudaram:** a pessoa convidada precisa ter conta, então se inscreve como aluno e, ao aceitar o convite, passa ao perfil do cargo (professor, coordenação ou direção).

- A etapa fica em `users.signup_step` (`null` = cadastro concluído, o caso de todas as contas anteriores). Quem sai no meio volta na etapa em que parou.
- Com o Google, o e-mail já vem confirmado e a etapa do código some.
- Quem garante a ordem é a API: com `signup_step` preenchido, só respondem as rotas marcadas com `@AllowDuringSignup()`. A etapa do plano só avança quando `EntitlementsService` mostra Premium.
- Cobrança pendente mantém a pessoa na tela do pagamento até o provedor confirmar.
- Telas em `/cadastro/:etapa` (`lumina-app/src/pages/SignupFlow.tsx`), regras em `lumina-app/src/lib/signup-flow.ts` e `lumina-backend/src/signup`.

**Antes de publicar:** aplicar a migration `20261228120000_cadastro_em_etapas` (sem a coluna, nenhum login funciona) e configurar o provedor de pagamento e os preços.

## Professores (definido em 28/12/2026)

Uma conta de professor só existe de duas formas:

1. **Por uma instituição**, que convida a pessoa. Já funciona: ela se inscreve como aluno, aceita o convite antes de pagar e passa a professor.
2. **Vendendo no marketplace**, com conta gratuita. Ainda não existe ([LUMINA_MARKETPLACE.md](LUMINA_MARKETPLACE.md)).

Não há inscrição avulsa nem plano individual de professor. As ferramentas dele fazem parte do plano da instituição (sob consulta):

| Recurso | Hoje |
| --- | --- |
| Correção de redação | Existe: o professor revisa a correção da IA. Quem envia a redação é o aluno |
| Gerar provas com questões do app | Existe (`/app/provas/gerar`), com versões e gabarito; também listas (`/app/listas/gerar`) |
| Cartão-resposta e gabarito | Existe |
| Desempenho dos alunos | Existe (`/app/acompanhamento`, `/app/comparar`, `/app/relatorios`) |
| Adaptar questões do app para os alunos | **Falta.** Só há "criar questão parecida" |

A definir: o que acontece com contas de professor sem instituição criadas antes desta regra. Por enquanto, elas continuam funcionando.

## Benefício de fundador

Campanha de lançamento combinada em 11/11/2026:

- só **alunos independentes** (`STUDENT_INDEPENDENT`); instituições e alunos de instituição ficam de fora;
- **100 vagas**, por ordem de cadastro;
- cada fundador ganha **Premium sem cobrança por 4 meses** a partir da concessão;
- a campanha vale **por 6 meses** (cadastros de 11/11/2026 até 11/05/2027).

Como funciona:
- **Cadastros novos** (e-mail/senha e Google) recebem o benefício logo após o cadastro, pelo `FoundersService`. Uma trava consultiva e o `founder_number` único impedem passar do número de vagas, mesmo com cadastros simultâneos. Uma falha na concessão nunca derruba o cadastro.
- **Alunos que já existiam:** a migration concede o benefício aos primeiros 100 alunos independentes por data de cadastro, com 4 meses a partir da aplicação da migration. Contas internas e de teste (`@lumina.app`, `@lumina.dev`, `@lumina.internal`) ficam de fora.
- Um fundador pode assinar antes do fim do benefício: a primeira cobrança vence no dia em que o benefício acaba, então ele não paga em dobro.
- Configuração: `FOUNDER_STUDENT_SLOTS`, `FOUNDER_GRANT_MONTHS`, `FOUNDER_CAMPAIGN_STARTS_AT`, `FOUNDER_CAMPAIGN_ENDS_AT`. Mudar a configuração não altera concessões já feitas.

## Plano anual (oferta principal)

Combinado em 12/11/2026 para reduzir churn: o **anual parcelado no cartão** é a oferta principal e vem pré-selecionado com o selo "Mais escolhido" e a economia em relação a 12 meses do mensal. O mensal continua disponível.

- Preço total em `PLAN_PREMIUM_YEARLY_PRICE`; parcelas de 1 a `PLAN_YEARLY_MAX_INSTALLMENTS` (padrão 12), escolhidas pelo aluno antes de criar a cobrança (o número de parcelas é fixo na criação no Asaas).
- No Asaas, assinatura não aceita parcelamento: o anual é uma **cobrança parcelada no cartão** (`POST /v3/payments` com `installmentCount` e `totalValue`; em 1x, cobrança simples). Cada parcela é uma cobrança com webhook próprio e o campo `installment`.
- **Acesso:** qualquer parcela paga garante 12 meses a partir do vencimento da 1ª parcela + 3 dias.
- **Parcela em atraso:** `PAST_DUE` e o acesso fica no máximo mais 7 dias; pagar a parcela devolve o ano inteiro.
- **Sem renovação automática.** Nos últimos 30 dias o app mostra o aviso e o botão "Renovar"; a nova cobrança vence quando o acesso atual acaba.
- **Arrependimento (CDC, art. 49):** nos 7 primeiros dias, "Cancelar" estorna o parcelamento inteiro (`POST /v3/installments/{id}/refund`; em 1x, `POST /v3/payments/{id}/refund`) e encerra o Premium na hora. Depois disso não há cobrança a cancelar. O estorno no cartão pode levar até 10 dias úteis.
- Anual ainda não pago: "Cancelar" remove a cobrança (`DELETE /v3/installments/{id}`).
- Trocar de ideia antes de pagar (anual ↔ mensal ou outro número de parcelas) descarta a cobrança pendente e cria a nova.

Ponto a validar no sandbox: a documentação do Asaas não diz se, no cartão, todas as parcelas são confirmadas de uma vez ou mês a mês. As regras acima funcionam nos dois casos.

## Provedor em uso (definido em 30/12/2026)

Os dois provedores ficam no código; `PAYMENT_PROVIDER` escolhe quem recebe as cobranças **novas**: `MERCADO_PAGO` (padrão, em uso) ou `ASAAS`. As cobranças já criadas seguem no provedor delas. As seções "Plano anual" e "Cobrança (Asaas)" descrevem o Asaas.

## Links fixos do Mercado Pago (modo escolhido em 30/12/2026)

A administração cria um link por plano no painel do Mercado Pago e o coloca em `MERCADO_PAGO_MONTHLY_LINK` e `MERCADO_PAGO_YEARLY_LINK`. Preços combinados: mensal R$ 36,99; anual R$ 358,80 (12x de R$ 29,90). **O valor do link e o preço da configuração precisam ser iguais**: o app mostra o preço, mas quem cobra é o link.

O link é igual para todos e não diz quem pagou. Por isso o acesso não é liberado sozinho:
1. O aluno escolhe o plano, abre o link e paga.
2. Volta ao app, informa o nome de quem pagou (e o número da operação, se tiver) e envia.
3. A administração abre `/app/pagamentos`, acha o pagamento no Mercado Pago, confere nome, valor e situação, digita o número da operação e confirma. O Premium vale a partir daí, por 1 ou 12 meses.

Regras (`payment-links.service.ts`):
- o mesmo número de operação não libera duas contas;
- "Não encontrei" avisa o aluno, que corrige os dados e envia de novo;
- quem avisou e cancelou continua na fila, porque o dinheiro pode ter entrado;
- reembolso: o aluno pede até 7 dias depois da confirmação; a administração devolve no Mercado Pago e depois encerra o acesso em `/app/pagamentos`;
- contestação do cartão não chega ao app: acompanhar no Mercado Pago.

Não usa token nem webhook. Sem link, o plano sai pela API, como na próxima seção, com liberação automática. A cobrança por link se identifica por `billing_type = 'LINK'`; o andamento fica em `note` (JSON). Sem migration.

## Cartão dentro do app (Mercado Pago)

Decidido em 31/12/2026: o aluno digita o cartão na Lumina uma vez e a cobrança se repete sozinha, no mensal e no anual. Liga com `MERCADO_PAGO_PUBLIC_KEY` (Public Key da mesma aplicação do Access Token, não é segredo). Sem ela, valem as seções abaixo. Não há migration: a marca fica em `billing_type = 'CARD'` e os detalhes, em `note` (JSON).

- **Dados do cartão:** os campos são quadros do Mercado Pago (MercadoPago.js, *secure fields*). O navegador recebe um código de uso único e só ele vai para a nossa API. Guardamos a bandeira e os quatro últimos números.
- **Mensal:** uma cobrança por mês até cancelar. Cancelar encerra a assinatura no Mercado Pago; o que foi pago vale até o fim.
- **Anual:** compromisso de **12 cobranças mensais** (R$ 358,80 = 12 x R$ 29,90). Cada uma libera um mês. "Cancelar" só desliga a renovação: as cobranças seguem até a 12ª e aí a API encerra a assinatura no Mercado Pago, cerca de um mês antes da cobrança seguinte. Se o encerramento falhar, `endDue` fica gravado e a rotina de renovações tenta de novo.
- **Renovação do anual:** depois da 12ª cobrança sai o e-mail `annual_renewal_notice`; sem desligar, começa outro ano de 12 cobranças.
- **Quando o Premium é liberado:** só depois da primeira cobrança aprovada, que o Mercado Pago faz algum tempo depois do cadastro do cartão.
- **Cobrança recusada:** o acesso vale até o fim do que foi pago (com 3 dias de folga). O aluno troca o cartão em "Meu plano" (`POST /billing/card`).
- **Reembolso:** nos 7 primeiros dias depois do primeiro pagamento, `POST /billing/cancel` com `{ "refund": true }` devolve o valor, encerra a assinatura e corta o acesso.
- **Sem resposta do Mercado Pago ao assinar:** o pedido fica em aberto e não deixa assinar de novo, para não cobrar duas vezes. A busca pela referência, a rotina ou o aviso ligam a assinatura ao pedido; se nada aparecer em 30 minutos, ele é desfeito.
- **Excluir a conta** com o anual em andamento exige falar com o apoio.
- **Pedido antigo por link fixo:** com o pagamento no app ligado, os links fixos não são mais oferecidos. Um pedido antigo sem aviso de pagamento fica recolhido em "Já pagou pelo link antigo?" e é trocado quando o aluno faz a compra nova.
- **Fora desta entrega:** Pix Automático e débito (a documentação de Assinaturas não oferece no Brasil) e Google Pay (sem menção).

### Tela de pagamento e formas de pagamento

Endereço: `/app/assinar?plano=mensal|anual`, sem menu nem botões flutuantes. No cadastro, a mesma tela aparece dentro da etapa do plano. Os dois planos oferecem as mesmas opções:

| Opção | Mensal | Anual |
| --- | --- | --- |
| Cartão de crédito | renova todo mês | 12 cobranças mensais |
| Pix (QR na tela) | 1 mês, sem renovação | 12 meses à vista, sem renovação |
| Conta do Mercado Pago | assinatura, na página deles | pagamento único na página deles, à vista ou parcelado |

**Pix** (`pix-payment.ts`): `POST /billing/checkout` com `{ "billingType": "PIX" }` cria um pagamento em `/v1/payments` e devolve o código e o QR, que valem 24 horas. O Premium é liberado pela mesma conferência dos outros pagamentos (aviso ou consulta da tela). Enquanto está em aberto, `billing_type = 'PIX'` e o código fica em `note`; depois de pago, ele é apagado. Trocar de forma de pagamento ou cancelar encerra o código antigo. **A conta do Mercado Pago precisa ter uma chave Pix cadastrada**; sem ela, o app avisa e pede outra forma. Só o e-mail da conta do aluno vai para o Mercado Pago.

O CSP do site está em modo de aviso; antes de passar a bloquear, liberar os endereços do Mercado Pago em `worker/security-headers.mjs`.

## Mensal recorrente pela página do Mercado Pago

Decidido em 30/12/2026: o mensal renova até o aluno cancelar **dentro da Lumina**. Por isso ele usa a API de Assinaturas (`/preapproval`), que precisa de `MERCADO_PAGO_ACCESS_TOKEN`. Com o token, `MERCADO_PAGO_MONTHLY_LINK` é ignorado; o anual continua no link fixo, se houver.

1. O aluno informa o e-mail da conta do Mercado Pago (repassado, não guardado) e cadastra o cartão na página deles. Com e-mail diferente, o Mercado Pago recusa.
2. O Premium é liberado quando a primeira cobrança aparece aprovada, e vale até 1 mês depois dela, mais 3 dias de folga. Cada cobrança aprovada estende o período.
3. A leitura é feita quando chega um aviso, quando o aluno abre a tela do plano e na tarefa `subscription-renewals` (a cada 6 horas com movimento e no agendamento diário). A documentação não garante aviso de cada cobrança, por isso a tarefa existe.
4. Cobrança recusada: `PAST_DUE`, o acesso já pago continua. O aluno troca o cartão no Mercado Pago ou cancela e assina de novo.
5. Cancelar encerra a assinatura no Mercado Pago (definitivo) e mantém o que foi pago. Se o Mercado Pago não confirmar, o app mostra erro e não marca como cancelada.
6. Reembolso nos 7 primeiros dias: pelo e-mail de apoio; a devolução é feita no painel do Mercado Pago e o acesso acaba quando o estorno é lido.
7. Quem já tem Premium só é cobrado quando ele acabar.

## Cobrança (Mercado Pago)

Pagamento único por período, **sem renovação automática**: 1 mês ou 12 meses. A Lumina não recebe cartão nem CPF e não manda nome nem e-mail do aluno.

1. "Assinar" cria uma preferência (Checkout Pro) só daquele aluno, com o id da assinatura em `external_reference`, e abre o link na mesma aba.
2. O aluno escolhe Pix, boleto ou cartão na página do Mercado Pago. No anual, até `PLAN_YEARLY_MAX_INSTALLMENTS` parcelas; os juros dependem da configuração da conta, por isso o app não promete o valor da parcela.
3. O Mercado Pago devolve a pessoa para `/app/plano` (quem está no cadastro volta para a etapa do pagamento). **Essa volta não libera nada.** No Pix, a pessoa pode ter que voltar por conta própria.
4. O acesso é liberado quando a API consulta o pagamento no Mercado Pago e confere situação, valor, moeda e assinatura. A consulta acontece ao chegar o aviso e, enquanto a tela está aberta, no máximo a cada 15 segundos.

Regras (`mercado-pago.service.ts` e `mercado-pago-events.ts`):
- o aviso (`POST /billing/webhooks/mercado-pago`) precisa da assinatura `x-signature` válida; do conteúdo dele só se usa o número do pagamento;
- avisos repetidos ou simultâneos não somam período; um segundo pagamento da mesma cobrança não soma e fica registrado em `payment_webhook_events.error`, para estorno manual;
- quem ainda tem acesso não perde dias: o período novo começa no fim do atual;
- estorno ou contestação encerra o acesso na hora;
- "Cancelar" antes de pagar encerra o link; até 7 dias depois da aprovação, estorna tudo; depois disso não há o que cancelar;
- link antigo pago depois de cancelado libera o acesso, porque o dinheiro entrou;
- renovação: na última semana do mensal e nos últimos 30 dias do anual.

### Para ligar

1. Aplicar a migration `20261230150000_mercado_pago` **antes** de publicar a API: sem as colunas novas, a consulta de planos falha.
2. Em Mercado Pago Developers > Suas integrações, criar a aplicação (Checkout Pro).
3. Na Vercel (API), preencher `MERCADO_PAGO_ACCESS_TOKEN`, `PLAN_PREMIUM_MONTHLY_PRICE` e/ou `PLAN_PREMIUM_YEARLY_PRICE`. `FRONTEND_URL` precisa ser HTTPS para a volta automática.
4. Em Webhooks, cadastrar `https://SEU_BACKEND/billing/webhooks/mercado-pago` com os eventos "Pagamentos" e "Contestações" e copiar a assinatura secreta para `MERCADO_PAGO_WEBHOOK_SECRET`.
5. Testar com as credenciais de teste, fora da produção: com elas, uma compra de mentira libera acesso de verdade. O token de teste e o de produção começam com o mesmo prefixo (`APP_USR`): confira o seletor "Teste" ou "Produção" ao copiar. Pagamentos de teste não enviam aviso; a tela confirma pela consulta, e o aviso se testa com o botão "Simular" do painel.

A conferir no teste: o formato de encerramento do link, a busca de pagamentos por referência e a assinatura do aviso foram feitos pela documentação e pelo SDK oficial, sem chamada real.

## Cobrança (Asaas)

Fluxo do aluno em `/app/plano`:
1. Informa CPF/CNPJ e a forma de pagamento (PIX, boleto, cartão ou escolher na hora).
2. O backend cria o cliente e a assinatura mensal no Asaas e devolve o link da cobrança (`invoiceUrl`).
3. O aluno paga na página do Asaas. **A Lumina não recebe dados de cartão nem guarda o CPF.**
4. O webhook confirma o pagamento e libera o Premium.

Regras do webhook (`POST /billing/webhooks/asaas`, função pura em `asaas-events.ts`):
- autenticação pelo header `asaas-access-token`, comparado em tempo constante com `ASAAS_WEBHOOK_TOKEN`;
- o evento é gravado antes de processar (`payment_webhook_events`, chave única `provider + event_id`), porque o Asaas entrega "pelo menos uma vez"; repetido é ignorado;
- pagamento confirmado ou recebido: ativa até o vencimento + 1 mês + 3 dias de folga, sem nunca encurtar um período pago;
- cobrança vencida: `PAST_DUE`, mantendo o acesso já pago;
- estorno ou chargeback: corta o acesso na hora;
- assinatura removida ou inativada: `CANCELED`, mantendo o acesso já pago;
- erro inesperado responde 500 para o Asaas reenviar; o evento fica gravado sem `processed_at`.

Cancelamento (`POST /billing/cancel`): remove a assinatura no Asaas (cobranças em aberto somem) e mantém o acesso pago até o fim do período.

## Administração

Só contas `ADMIN`:
- `GET /billing/admin/subscriptions`: assinaturas, concessões e situação da campanha de fundadores;
- `POST /billing/admin/grants`: Premium para um aluno (`email`) ou licença institucional (`institutionId`), com `months`, `endsAt` ou sem prazo, e `note` obrigatória;
- `POST /billing/admin/grants/:id/revoke`: revoga concessão manual ou de fundador (assinatura paga se cancela pelo aluno ou no Asaas).

Licença institucional ainda é concedida pela administração (contrato fora do app). Cobrança institucional pelo Asaas fica para a Fase 3. No site, o plano de escolas aparece só como **sob consulta** (28/12/2026); o valor é combinado pela quantidade de alunos/usuários, mas **o sistema ainda não controla essa quantidade**.

## Configuração

Variáveis em `lumina-backend/.env` (ver `.env.example`):

| Variável | Para quê |
| --- | --- |
| `PAYMENT_PROVIDER` | `MERCADO_PAGO` (padrão) ou `ASAAS` |
| `MERCADO_PAGO_MONTHLY_LINK` / `MERCADO_PAGO_YEARLY_LINK` | Links criados no painel do Mercado Pago; com eles, a liberação é manual |
| `MERCADO_PAGO_ACCESS_TOKEN` | Access Token da aplicação |
| `MERCADO_PAGO_PUBLIC_KEY` | Public Key da mesma aplicação; liga o cartão dentro do app |
| `MERCADO_PAGO_WEBHOOK_SECRET` | Assinatura secreta dos Webhooks |
| `ASAAS_API_KEY` | Chave da API (`$aact_hmlg_…` no sandbox, `$aact_prod_…` em produção) |
| `ASAAS_ENVIRONMENT` | `sandbox` (padrão) ou `production` |
| `ASAAS_WEBHOOK_TOKEN` | Token definido ao cadastrar o webhook no Asaas; valor aleatório longo, nunca a chave da API |
| `PLAN_PREMIUM_YEARLY_PRICE` | Preço total do anual, ex.: `299.00` (sem valor, só o mensal é oferecido) |
| `PLAN_YEARLY_MAX_INSTALLMENTS` | Máximo de parcelas do anual (1 a 12, padrão 12) |
| `PLAN_PREMIUM_MONTHLY_PRICE` | Preço mensal, ex.: `29.90` |
| `SIGNUP_OPEN_PROFILES` | Quem pode se inscrever; vazio = só alunos |

No painel do Asaas, cadastre o webhook apontando para `https://SEU_BACKEND/billing/webhooks/asaas`, com o mesmo token, e os eventos de cobrança e de assinatura.

Antes de produção:
1. Aplicar a migration: `npm run prisma:migrate:deploy` em `lumina-backend`.
2. Testar o fluxo completo no sandbox (assinar, pagar a cobrança de teste, cancelar).
3. Trocar para a chave e o ambiente de produção.

## Testes

- `lumina-backend/src/plans/plans.spec.ts`: limites, períodos, fundador, CPF/CNPJ, regras do webhook, cliente do Asaas e consumo atômico.
- `lumina-backend/src/plans/billing.service.spec.ts`: webhook (token, idempotência, entrega simultânea), checkout (Asaas, fundador, falhas) e concessão de fundador.
- `lumina-backend/src/signup/signup.spec.ts`, `lumina-app/test/cadastro-etapas.check.ts` e `lumina-app/e2e/cadastro.spec.ts`: cadastro em etapas.
- `lumina-app/test/planos.check.ts`: textos e máscaras da página "Meu plano".
