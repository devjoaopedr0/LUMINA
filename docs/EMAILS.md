# Sistema de e-mails

> **Status (29/11/2026):** código e testes prontos. **Nada foi ativado:** faltam domínio, DNS, contas no Zoho e na Brevo, a chave da API e a migration `20261129200000_email_system`. Configuração externa em [DOMINIO_E_DNS.md](DOMINIO_E_DNS.md).

## Arquitetura

```
Auth · Assinaturas · Cronograma ─► EmailService.enqueue ─► tabela email_messages
Automações diárias (EmailLifecycleService) ──┘                     │
                                        EmailOutboxService (a cada 30 s)
                              confere conta, preferências, limites e situação
                                                                   │
Verificação e senha ─► MailerService (direto) ─► EmailService.deliver ─► provedor
```

Tudo fica em `lumina-backend/src/mailer/`:

| Arquivo | Função |
| --- | --- |
| `email-catalog.ts` | Tipos de e-mail, categorias, remetentes, preferências e limites |
| `email-config.ts` | Lê o ambiente e decide o modo de envio |
| `email-provider.ts` | Interface `EmailProvider` e os provedores Brevo, Resend e preview |
| `email-router.ts` | Divisão entre Brevo e Resend (`EMAIL_PROVIDER=dual`) |
| `email-template.ts` | Layout único, versão em texto e proteções de conteúdo |
| `email.service.ts` | Ponto único: `enqueue` (fila), `sendDirect` (com segredo) e `deliver` |
| `email-content.service.ts` | Monta cada mensagem com os dados do momento |
| `email-outbox.service.ts` | Processa a fila: reserva, conferências, novas tentativas |
| `email-lifecycle.service.ts` | Automações por data, uma vez por dia |
| `weekly-summary.ts`, `billing-emails.ts` | Regras puras do resumo e dos eventos do Asaas |
| `email-preferences.service.ts`, `unsubscribe-token.ts` | Preferências e link de descadastro |
| `email-campaigns.service.ts` | Comunicados da administração |
| `mailer.service.ts` | Código de verificação e link de senha |

**Por que não há uma fila externa nem um barramento de eventos.** O projeto já usava chamadas diretas entre serviços e tarefas com `setInterval`. A tabela no Postgres segue esse padrão e não perde mensagens se o servidor reiniciar. Cada mensagem é reservada com uma atualização condicional, então duas instâncias não enviam a mesma. Os limites por conta e as cotas dos serviços ficam no banco e somam todas as instâncias. Sem o banco de contadores, os limites por conta voltam para a memória. O limite de frequência supõe **uma instância** da API.

**Segredos não passam pela fila.** O código de verificação e o link de senha são enviados na hora e nunca são gravados nem registrados no log. Se o envio falhar de vez, a pessoa pede outro.

## Modos de envio

| Configuração | O que acontece |
| --- | --- |
| `EMAIL_ENABLED=true` e provedor completo | **full:** tudo ligado |
| `EMAIL_ENABLED` e `EMAIL_PROVIDER` ausentes, com `RESEND_API_KEY` | **auth-only:** só verificação e senha, pelo Resend, como antes |
| Qualquer outro caso | **off:** nada é enviado. Fora de produção, verificação e senha viram arquivos |

- Configuração incompleta (por exemplo, Brevo sem chave) **desliga os e-mails e registra o erro**, sem derrubar a API.
- Fora do modo full, nada entra na fila. Ligar depois não dispara e-mails antigos.
- Todas as variáveis estão explicadas em `lumina-backend/.env.example`. Depois de mudá-las, reinicie a API.
- Do exemplo original ficaram de fora as que repetiriam outras: `EMAIL_RETRY_ENABLED` (use `EMAIL_MAX_RETRIES=0`), `EMAIL_TEMPLATE_BASE_URL` e `APP_URL` (os links usam `FRONTEND_URL`), `APP_NAME` (use `EMAIL_FROM_NAME`) e `API_URL` (nenhum e-mail aponta para a API).

### Dois serviços (`EMAIL_PROVIDER=dual`)

Precisa de `BREVO_API_KEY`, `RESEND_API_KEY`, da migration `20261130200000_serverless_support` e do domínio e dos remetentes verificados **nos dois serviços**. Neste modo, `RESEND_FROM_EMAIL` não é usado: os dois enviam com os mesmos remetentes.

| E-mails | Serviço | Limite padrão |
| --- | --- | --- |
| Essenciais, incluindo códigos e links de senha | Brevo, com o Resend de reserva | 300 por dia na Brevo e, no Resend, até 100 por dia e 3.000 por mês, somando todos os tipos |
| Demais | Só o Resend | 70 por dia e 2.100 por mês; 30 por dia ficam reservados para os essenciais |

- **O sistema só troca de serviço quando o primeiro recusa com certeza** (cota, limite de uso, chave, remetente ou créditos). Sem resposta, o e-mail pode ter saído. Nesse caso, ele fica preso ao mesmo serviço, mesmo nas novas tentativas, porque a chave de repetição de um não vale no outro. A coluna `provider` guarda essa escolha; nos envios diretos, ela vale só para aquele envio.
- **Cota esgotada:** a mensagem da fila tenta de novo em 1 h, sem gastar tentativas, até o prazo dela. Código e senha não esperam: a pessoa precisa pedir outro.
- **Sem o banco de contadores**, só os essenciais saem. O log avisa ao chegar a 80% de cada limite.
- A contagem é cautelosa: tentativas recusadas também contam. Dia e mês seguem o UTC, como no Resend (o dia vira às 21h de Brasília). **O horário da virada na Brevo não foi confirmado.** Envios feitos por fora da Lumina não entram na conta, e e-mails recebidos no Resend também gastam a cota dele.
- Confira os limites no painel e ajuste `EMAIL_BREVO_DAILY_LIMIT`, `EMAIL_RESEND_DAILY_LIMIT`, `EMAIL_RESEND_MONTHLY_LIMIT` e `EMAIL_RESEND_RESERVE`. Use só **uma conta em cada serviço**: criar mais contas para somar cotas pode violar as regras deles.
- **Resumo semanal:** com 70 envios por dia e prazo de 48 h, nem todos recebem se houver muitos alunos. Mantenha o resumo desligado até criar a divisão por dias ou contratar um plano maior.
- Os dois serviços recebem o endereço e o conteúdo das mensagens. Inclua **ambos** na Política de Privacidade e na revisão jurídica.

## Tipos de e-mail

**Essenciais:** sempre enviados, sem opção de desligar e sem link de descadastro.

| Tipo | Quando | Remetente |
| --- | --- | --- |
| Código de verificação, link de senha | Pedido da pessoa (envio direto) | notificações |
| `welcome` | Depois de **confirmar o e-mail**, ou ao criar a conta com o Google | notificações |
| `password_changed` | Senha criada, trocada ou redefinida | notificações |
| `google_linked` | Login com Google ligado a uma conta que já existia | notificações |
| `subscription_started` | Assinatura criada, ainda sem pagamento | suporte |
| `payment_confirmed`, `subscription_renewed` | `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED` ou `PAYMENT_RECEIVED_IN_CASH` | suporte |
| `payment_refused` | `PAYMENT_CREDIT_CARD_CAPTURE_REFUSED` ou `PAYMENT_REPROVED_BY_RISK_ANALYSIS` | suporte |
| `payment_failed` | `PAYMENT_OVERDUE` | suporte |
| `payment_refunded` | `PAYMENT_REFUNDED` | suporte |
| `subscription_cancelled` | Cancelamento no app, ou `SUBSCRIPTION_DELETED` / `SUBSCRIPTION_INACTIVATED` | suporte |
| `subscription_expiring` | Faltam 7 dias ou menos (não vale para as que renovam sozinhas) | suporte |
| `annual_renewal_notice` | 12ª cobrança do anual no cartão: avisa a data da renovação | suporte |
| `annual_renewal_off` | Renovação do anual desligada: diz quantas cobranças faltam | suporte |
| `subscription_expired` | O acesso terminou e não há outro em vigor | suporte |
| `access_granted` | A administração liberou o Premium | suporte |

**Educacionais:** ligados por padrão, com opção de desligar.

| Tipo | Preferência | Quando |
| --- | --- | --- |
| `diagnostic_completed` | `studyUpdates` | Fim do diagnóstico, com pelo menos 5 respostas nas últimas 3 h. Uma vez por conta |
| `study_plan_generated` | `studyUpdates` | Cronograma criado. No máximo um por dia |
| `review_reminder` | `reviewReminders` | Há revisão pendente e a pessoa estudou nos últimos 7 dias. No máximo um a cada período de 3 dias |
| `weekly_summary` | `weeklySummary` | Segunda-feira, sobre a semana anterior. Sem estudo suficiente, não sai |
| `reengagement` | `reengagement` | 10 a 30 dias sem estudar nem entrar. Um por pausa; nunca para quem não estudou na plataforma |

Os dois primeiros saem sempre que os e-mails estão ligados. Os três últimos precisam também da própria variável (`EMAIL_REVIEW_REMINDER_ENABLED`, `EMAIL_WEEKLY_SUMMARY_ENABLED`, `EMAIL_REENGAGEMENT_ENABLED`).

**Promocionais:** desligados por padrão e só com autorização. São `product_news` e `promotion`, enviados por contato@ e ligados por `EMAIL_MARKETING_ENABLED`.

### O que ficou de fora, e por quê

- **Novo login relevante:** as sessões não guardam aparelho nem local, então não dá para saber o que é relevante. Avisar a cada login seria excesso.
- **Troca de e-mail e de plano:** esses fluxos não existem no app. O plano muda só por uma nova assinatura.
- **Benefício de fundador:** não tem e-mail no início; os de fim de acesso funcionam.
- **`question_answered`, `simulation_completed`, `essay_submitted`, `first_task_completed`, `error_review_completed`, `diagnostic_started`:** um e-mail por ação seria spam. Questões e simulados entram no resumo semanal, e a correção da redação já avisa dentro do app.

## Regras de envio

- **Sem duplicatas:** cada acontecimento tem uma `dedupe_key` única. `CONFIRMED` e `RECEIVED` da mesma cobrança geram um e-mail, e as parcelas do anual também.
- **Situação atual:** a mensagem é montada na hora do envio. Se a revisão já foi feita, o pagamento regularizado ou a pessoa voltou, ela é descartada (`not_applicable`).
- **Frequência:** lembrete, resumo, retorno e promocionais respeitam 20 h de intervalo e no máximo 3 em 7 dias. O que passa do limite é descartado.
- **Horário:** não essenciais só saem das 8h às 20h (Brasília). Os essenciais saem a qualquer hora.
- **Quem recebe:** só contas ativas com endereço válido. Os não essenciais exigem também e-mail confirmado. Domínios em `EMAIL_BLOCKED_DOMAINS` nunca recebem.
- **Novas tentativas:** até 3, após 1, 5 e 15 min, com a **mesma chave de repetição**. A Brevo documenta 30 min de validade para essa chave. Passado esse prazo e sem saber se a mensagem saiu, só as essenciais são tentadas de novo, com um pequeno risco de repetição.
- **Chave inválida, remetente recusado ou falta de créditos:** a fila pausa por 1 h e nenhuma tentativa é gasta. Cada mensagem tem prazo para sair: 72 h nas essenciais e promocionais, 48 h no resumo e 24 h nas demais.
- **Limites por conta:** 5 pedidos de senha e 5 reenvios de código por hora, e 10 tentativas de código a cada 15 min.

**Limitação:** o e-mail entra na fila logo depois que a assinatura é gravada, mas não na mesma transação, para que ele nunca atrapalhe o pagamento. Se a fila falhar ou o servidor cair nesse instante, o aviso pode se perder. A assinatura não é afetada.

## Brevo

- `POST https://api.brevo.com/v3/smtp/email`, com a chave no cabeçalho `api-key`. A [referência oficial](https://developers.brevo.com/reference/sendtransacemail) foi consultada em 29/11/2026.
- A chave de repetição vai no corpo, em `headers.idempotencyKey` (UUID), conforme a [página sobre repetição](https://developers.brevo.com/docs/heterogenous-versions-batch-emails). **A página trata de envios em lote, e o comportamento no envio simples não foi confirmado.** Confira no primeiro teste real (passo 6 da ativação).
- Uma resposta 400 com `duplicate_parameter`, `duplicate_request` ou `Request already processed` conta como enviada.
- No limite de uso (429), o sistema espera o tempo indicado em `x-sib-ratelimit-reset`, até 1 h.
- Os modelos ficam no código, e não no painel da Brevo. Assim são testados e continuam iguais se o provedor mudar.
- A referência diz que cabeçalhos padrão de e-mail não são aceitos. Por isso não há `List-Unsubscribe`; o descadastro usa o link do rodapé. **Antes de envios promocionais em volume**, confirme com a Brevo como oferecer o descadastro em um clique, que grandes provedores de e-mail podem exigir.
- **Rastreamento:** o código não pede rastreamento de abertura nem de cliques, mas ele pode estar ligado na conta da Brevo. Desligue: o público inclui menores, e links reescritos deixariam o link de senha passar por terceiros.
- Endereços com erro e denúncias de spam são tratados no painel da Brevo. O app não recebe esses eventos.

## Preferências, descadastro e comunicados

| Método e rota | Acesso | Função |
| --- | --- | --- |
| `GET /email/preferences` | Login | Consulta |
| `PATCH /email/preferences` | Login | Muda só o que for enviado. Campos desconhecidos são recusados, então não há como desligar os essenciais |
| `POST /email/unsubscribe` | Token do e-mail | `{ token, all }`. Só desliga; nunca liga |
| `POST /email/campaigns` | Administração | Simula ou envia um comunicado |

No app, ficam em **Meu perfil → Preferências de e-mail** e em `/descadastrar`. Abrir o link não basta, é preciso clicar no botão, porque antivírus abrem links sozinhos. O token não expira, não dá acesso à conta e deixa de valer se o `JWT_SECRET` mudar.

Para enviar um comunicado, primeiro **simule** para ver quantas pessoas receberiam. Só `"dryRun": false` envia. Repetir o mesmo texto retoma um envio interrompido, sem duplicar.

```json
{ "kind": "product_news", "subject": "…", "title": "…", "body": "Parágrafo 1\n\nParágrafo 2", "ctaLabel": "Conhecer", "ctaPath": "/app/caderno-formulas", "dryRun": true }
```

## Segurança e LGPD

- **Dados mínimos:** a fila não guarda endereço nem conteúdo, só ids e datas, e até isso é apagado quando a mensagem termina. O histórico fica 180 dias. Excluir a conta apaga os registros dela.
- **Autorização:** novidades e ofertas guardam a data do aceite, que é apagada se a pessoa desligar.
- **Logs:** não incluem endereço, token, código, chave nem a resposta do provedor.
- **Conteúdo:** todo texto dinâmico é escapado, o assunto fica em uma linha, os links só apontam para o app e nomes com cara de link ficam fora da saudação.
- **Senha:** o link vale 30 min e uma vez só, mesmo com dois pedidos juntos. Redefinir a senha **encerra todas as sessões**.
- **Menores de idade:** o app não pergunta a idade. Por isso os promocionais nascem desligados e não há perfil de comportamento. **Antes de ligar `EMAIL_MARKETING_ENABLED`**, peça uma revisão jurídica sobre publicidade para adolescentes e consentimento dos responsáveis (LGPD, art. 14). Enquanto isso, deixe `false`.
- **Política de Privacidade:** já cita provedores de envio de e-mail. Peça para a revisão avaliar se ela deve citar a Brevo, as automações e uma possível transferência internacional. O texto e a versão dos Termos não foram alterados.

## Testar sem enviar e-mails reais

- **Testes automatizados:** sob o Vitest o provedor é sempre nulo, sem rede. Rode `npx vitest run src/mailer`.
- **Modelos no navegador:** em desenvolvimento, use `EMAIL_ENABLED=true` e `EMAIL_PROVIDER=preview`, **com um banco de desenvolvimento** que tenha a migration. Os e-mails viram `.html` e `.txt` em `lumina-backend/.email-preview/`. A pasta fica fora do git, mas pode conter códigos e links válidos: apague depois.
- Não use o banco de produção nesse teste: as mensagens seriam marcadas como enviadas.
- Com `RESEND_API_KEY` no `.env` e as outras duas variáveis ausentes (modo auth-only), pedir senha ou código **envia de verdade**.

## Criar um tipo de e-mail

1. Inclua o tipo em `EMAIL_CATALOG` (`email-catalog.ts`). Se não for essencial, ele precisa de uma preferência.
2. Escreva o texto em `email-content.service.ts`, usando só dados reais. Devolva `null` quando não fizer mais sentido enviar.
3. Peça o envio **depois** de gravar a ação: `await this.emails?.enqueue({ kind, userId, dedupeKey, refs })`. A `dedupeKey` identifica o acontecimento, e `refs` leva só ids e datas. Receba o serviço com `@Optional() private readonly emails?: EmailService`.
4. Teste o conteúdo, o caso `null` e a chave.

**Preferência nova:** inclua em `PREFERENCE_KEYS`, nos rótulos e nos padrões. Depois, acrescente a coluna (com migration), o campo no DTO e, no app, `lib/email-preferences.ts`.

**Remetentes:** mude as variáveis `EMAIL_FROM_*`, depois de verificar cada endereço na Brevo. Com o Resend, vale sempre `RESEND_FROM_EMAIL`.

**Outro provedor:** implemente `EmailProvider` e classifique as falhas em `transient`, `ambiguous`, `configuration` ou `permanent`. Depois, inclua-o em `createEmailProvider`, em `email-config.ts` e na validação do ambiente.

## Ativar em produção

1. Conclua o [guia de domínio e DNS](DOMINIO_E_DNS.md): domínio autenticado, remetentes verificados e `suporte@` recebendo.
2. Faça backup do banco. Aplique as migrations pelo seu computador, como em [DEPLOY_CLOUDFLARE.md](DEPLOY_CLOUDFLARE.md); a publicação não faz isso. No servidor, as variáveis de e-mail ficam em `deploy/oracle/api.env`.
3. Publique o app e a API com `EMAIL_ENABLED=false` e confira cadastro e login. **Atenção:** com `false`, códigos e links de senha não são enviados. Se o Resend já estiver em uso, deixe `EMAIL_ENABLED` e `EMAIL_PROVIDER` **ausentes** até o passo 5.
4. No painel da hospedagem, confira `FRONTEND_URL` e `CORS_ORIGIN`. Com um só domínio, use esse endereço; no Docker Compose, os dois vêm de `SITE_URL`. Com domínios separados, use o do **app**, e não o do site. Se a URL da API mudar, atualize também o retorno do login com Google. Nunca coloque chaves em arquivos do repositório.
5. Cadastre `BREVO_API_KEY` e os remetentes, com `EMAIL_PROVIDER=brevo` e `EMAIL_ENABLED=true`. Deixe as automações em `false` e reinicie (no servidor, rode `docker compose up -d` em `deploy/oracle`). O log deve mostrar `modo full, provedor brevo`. Para usar os dois serviços, verifique também o domínio no Resend e use `EMAIL_PROVIDER=dual`; o log mostra `provedor dual`.
6. Com uma conta sua, teste verificação, boas-vindas e senha, e confira SPF, DKIM e DMARC nos detalhes da mensagem recebida. Na Brevo, repita um envio de teste com a mesma chave e veja se só um e-mail chega.
7. Teste os pagamentos no **sandbox** do Asaas. Confira se o webhook tem os eventos da tabela acima, inclusive os dois de recusa, e valide os nomes no painel do Asaas. O código só reage ao que o webhook entrega.
8. Ligue uma automação por vez, com alguns dias entre elas. Acompanhe erros de entrega e denúncias de spam.

**Desligar:** use `EMAIL_ENABLED=false` e reinicie. Isso também para os códigos e links de senha. Para voltar ao Resend, remova `EMAIL_ENABLED` e `EMAIL_PROVIDER` e mantenha `RESEND_API_KEY`. O que ficou na fila espera e, se vencer, é descartado.

## Problemas comuns

```sql
select kind, status, reason, count(*) from email_messages
where created_at > now() - interval '7 days' group by 1, 2, 3 order by 4 desc;
```

| Sintoma ou `reason` | O que fazer |
| --- | --- |
| Log "E-mails desligados: …" | Corrija a variável citada e reinicie |
| Log "Fila de e-mails indisponível … P2021", ou 503 nas preferências | Aplique a migration |
| `configuration:401…` ou `403` | Confira a chave, o remetente, a ativação da conta e, se houver, o bloqueio por IP na Brevo |
| `configuration:…credits` | Faltam créditos na Brevo |
| `permanent:400:invalid_parameter` | Remetente ou destinatário recusado |
| `unsubscribed`, `frequency_limit`, `not_applicable`, `feature_disabled`, `too_old` | Descarte esperado pelas regras acima |
| `email_not_verified` | A pessoa ainda não confirmou o e-mail |
| `invalid_recipient` | Endereço inválido ou domínio bloqueado (contas de teste) |
| `unknown_delivery` | O servidor caiu durante o envio e repetir poderia duplicar |
| Chega no spam | Confira SPF, DKIM e DMARC e aumente o volume aos poucos |
| Link abre o endereço errado | Corrija `FRONTEND_URL` e reinicie |
