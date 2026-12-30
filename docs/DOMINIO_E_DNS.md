# Domínio, DNS, Zoho Mail e Brevo

> **Nada aqui foi configurado nem verificado.** O registro de `luminaeduapp.com.br`, o DNS, as caixas e os remetentes dependem de acesso aos painéis. **Copie os valores dos painéis oficiais:** este guia não traz valores prontos, porque eles mudam por conta, região e domínio.

## O que foi confirmado em 29/11/2026

| Assunto | Situação |
| --- | --- |
| Zoho: [MX](https://www.zoho.com/mail/help/adminconsole/configure-email-delivery.html), [SPF](https://www.zoho.com/mail/help/adminconsole/spf-configuration.html) e [DKIM](https://www.zoho.com/mail/help/adminconsole/dkim-configuration.html) | Confirmado nas páginas oficiais |
| Zoho: registro de verificação do domínio e aliases | **Não confirmado.** Siga o painel |
| Brevo: API de envio | Confirmado (ver [EMAILS.md](EMAILS.md)) |
| Brevo: registros do domínio, caminho no painel e bloqueio por IP | **Não confirmado.** A [página de ajuda](https://help.brevo.com/hc/en-us/articles/12163873383186) recusou o acesso automático; abra no navegador |
| Registro.br: caminho para editar a zona DNS | **Não confirmado.** Consulte a [ajuda](https://registro.br/ajuda/) |

## Endereços

| Uso | Endereço | Onde configurar |
| --- | --- | --- |
| Site | `https://luminaeduapp.com.br` | `VITE_SITE_URL` (landing) |
| Plataforma | `https://luminaeduapp.com.br/login` e `/app/...` | `FRONTEND_URL` e `CORS_ORIGIN`, só com o domínio |
| API | `https://luminaeduapp.com.br/api` | `GOOGLE_CALLBACK_URL`, que termina em `/api/auth/google/callback` |
| Senha, descadastro e preferências | `/redefinir-senha`, `/descadastrar` e `/app/perfil` na plataforma | Usam `FRONTEND_URL` |
| Verificação de e-mail | Por código, sem link | — |

**Decisão de 30/11/2026:** usar **um só domínio** na Cloudflare para o site, a plataforma e a API, que fica na Oracle ([DEPLOY_CLOUDFLARE.md](DEPLOY_CLOUDFLARE.md)). Até o domínio estar configurado, use o endereço `.workers.dev`. Para usar o domínio, a **Cloudflare passa a controlar o DNS**: copie para ela todos os registros, inclusive os de e-mail, **antes** de trocar os servidores DNS no Registro.br. Os registros de e-mail ficam como *DNS only*. Se depois cada parte tiver seu domínio, `FRONTEND_URL` deve ter o endereço do **app**, e o app precisa abrir qualquer rota direto.

Não troque as URLs de produção antes de o novo endereço funcionar com HTTPS. Mantenha o antigo durante a mudança e inclua os dois em `CORS_ORIGIN`, separados por vírgula. As variáveis `VITE_*` são lidas no build: depois de mudá-las, publique de novo. Ao mudar a API, cadastre o novo retorno no Google **antes** de trocar a variável e atualize a URL do webhook no Asaas.

## Caixas e remetentes

| Endereço | Tipo sugerido | Uso |
| --- | --- | --- |
| `suporte@` | **Caixa principal** | Remetente dos e-mails de assinatura. Desde 30/12/2026, o apoio e as respostas vão para `luminaeduapp.startup@gmail.com` (`EMAIL_REPLY_TO`) |
| `notificacoes@` | Alias | Conta, segurança e estudos |
| `contato@` | Alias | Contato e comunicados |
| `parcerias@`, `institucional@` | Alias | Atendimento humano |
| `newsletter@` | Alias (reserva) | O app ainda não usa. Para usá-lo nos comunicados, mude `EMAIL_FROM_CONTACT` |

Uma caixa paga basta, se o plano do Zoho permitir os aliases (confira o limite). **Criar o endereço no Zoho não o libera na Brevo:** lá, verifique `notificacoes@`, `suporte@` e `contato@`. Antes, todos precisam receber mensagens no Zoho.

## Passo a passo

Anote **todos** os registros atuais antes de mudar qualquer coisa. Mudanças de DNS podem demorar a valer.

### 1. Registro.br

1. Confirme que o domínio está registrado na sua conta e ative a verificação em duas etapas.
2. Descubra **quem controla o DNS**. Se os servidores DNS forem de outro serviço, os registros entram **lá**. Trocar os servidores sem copiar os registros derruba o site e o e-mail.
3. Se usar a Cloudflare, siga a etapa de domínio do [guia de publicação](DEPLOY_CLOUDFLARE.md): ela cria o registro do site. O que este guia chama de "registros do DNS" deve ser criado **na Cloudflare**.
4. Veja se o painel completa o nome do domínio. Se ele completar, digite só `app`; digitar o nome inteiro criaria `app.luminaeduapp.com.br.luminaeduapp.com.br`.

### 2. Zoho Mail (receber e responder)

1. Adicione o domínio e publique o registro de verificação mostrado no painel.
2. Crie `suporte@` e os aliases **antes** de trocar o MX.
3. **MX:** copie os valores do painel, que mudam conforme o data center. Deixe **só** os MX do Zoho e remova os antigos. **Não adicione MX da Brevo no domínio principal.** Se o painel dela pedir um MX, confirme antes para qual subdomínio ele é.
4. **SPF:** veja a próxima seção.
5. **DKIM:** gere a chave em *Domínios → (domínio) → Configuração de e-mail → DKIM*. Publique o TXT em `<seletor>._domainkey` com a chave inteira. Depois, verifique e ative.
6. Teste o recebimento em cada endereço e o envio pela caixa.

### 3. Brevo (envios automáticos)

1. Crie a conta, ative o envio transacional e proteja o acesso com verificação em duas etapas.
2. Adicione o domínio e publique **exatamente** os registros do painel: verificação, DKIM e, se ele pedir, SPF e DMARC. Os registros de DKIM do Zoho e da Brevo ficam em nomes diferentes, então um não substitui o outro.
3. Espere o painel mostrar o domínio como autenticado e verifique os três remetentes.
4. Desligue o rastreamento de abertura e de cliques (motivo em [EMAILS.md](EMAILS.md)).
5. Crie uma **chave de API** (não é a senha SMTP) só para o servidor. Cadastre-a em `BREVO_API_KEY`, no `api.env` do servidor ([DEPLOY_CLOUDFLARE.md](DEPLOY_CLOUDFLARE.md)). Nunca a coloque no código, no `.env` do repositório, em variáveis `VITE_*`, em prints ou em conversas. Se ela vazar, revogue e crie outra.
6. Veja se a conta bloqueia chamadas por IP. Se bloquear, libere os IPs de saída da API; o IP pode mudar em algumas hospedagens.

## SPF: um registro só

Um nome do domínio só pode ter **um** TXT que comece com `v=spf1`. Com dois, a validação falha, e os e-mails do Zoho e da Brevo são afetados. Se os dois serviços pedirem SPF **no mesmo nome**, junte-os. O exemplo mostra só o formato; não copie os textos entre `< >`:

```
v=spf1 include:<valor do painel do Zoho> include:<valor do painel da Brevo> ~all
```

1. Comece pelo registro atual e mantenha todo serviço que ainda envia e-mails pelo domínio, como o Resend.
2. Acrescente só o que cada painel pedir. **Se a Brevo não pedir SPF nesse nome, não inclua.**
3. Use um único `v=spf1` e um único `all`, no fim. Comece com `~all` e só use `-all` depois de confirmar todos os serviços que enviam.
4. O SPF aceita até 10 consultas de DNS, contando as de dentro de cada `include`. Confira com um validador.
5. Edite o registro existente, em vez de criar outro. Registros SPF de subdomínios são separados.

## DMARC

Também deve haver **um** registro só, o TXT em `_dmarc`. Se já existir, edite-o em vez de criar outro.

1. Com SPF e DKIM funcionando, comece com `p=none`, que só observa. Se um painel pedir algo diferente, veja se a mudança vale também para o outro serviço.
2. Para receber relatórios (`rua`), use uma caixa que exista. Se o endereço for de outro domínio, ele precisa autorizar o recebimento.
3. Confira se Zoho e Brevo passam **com alinhamento** (SPF ou DKIM no domínio do remetente).
4. Só depois de algumas semanas sem problemas, avance para `quarantine` e, por fim, `reject`.

## Conferência final

No PowerShell:

```powershell
Resolve-DnsName luminaeduapp.com.br -Type MX
```

```powershell
Resolve-DnsName luminaeduapp.com.br -Type TXT
```

```powershell
Resolve-DnsName _dmarc.luminaeduapp.com.br -Type TXT
```

- [ ] Só os MX do Zoho no domínio principal
- [ ] Um SPF e um DMARC
- [ ] DKIM ativo no Zoho e na Brevo
- [ ] Domínio autenticado e os três remetentes verificados na Brevo
- [ ] Todos os endereços recebendo
- [ ] Mensagem do Zoho e mensagem da Brevo aprovadas no SPF, DKIM e DMARC
- [ ] Site, app e API com HTTPS, e `/redefinir-senha` abrindo direto

Depois, siga **Ativar em produção** em [EMAILS.md](EMAILS.md).

## Landing page

O canonical e o `og:url` agora usam `VITE_SITE_URL` e, por padrão, o domínio oficial; antes apontavam para `www.lumina.com.br`. Os botões de entrar e criar conta já usavam `VITE_APP_URL`. O link de contato do rodapé só funciona com `VITE_CONTACT_EMAIL` preenchido.

Ainda falta, e depende de você:
- **Imagem de compartilhamento:** o site aponta para `/og-image.png`, que não existe. Depois de criá-la, use o endereço completo.
- **Links do rodapé:** redes sociais, Termos, Privacidade e outros ainda apontam para `#`.
- **`robots.txt` e sitemap:** não existem. Crie quando o endereço final estiver no ar.
