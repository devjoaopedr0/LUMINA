# Publicar a Lumina: Cloudflare grátis e API na Oracle

> **Nada foi publicado.** Tudo foi testado em um computador com Windows, com o ambiente local da Cloudflare. A imagem Docker, o túnel e o Workers VPC só podem ser testados no servidor e na sua conta. A lista está no fim deste guia.

## Como fica

```
Navegador ─► Cloudflare (um domínio, plano grátis)
              ├─ /                  site        ┐ arquivos de dist-web
              ├─ /login, /app/...   plataforma  ┘ (worker/index.mjs)
              └─ /api/...  ─► túnel ─► API em Docker na Oracle ─► Supabase
```

- **A API não cabe no plano grátis da Cloudflare:** o Workers permite [10 ms de CPU por requisição](https://developers.cloudflare.com/workers/platform/limits/), e conferir uma senha com segurança leva bem mais. Os [Containers](https://developers.cloudflare.com/containers/pricing/) exigem o plano pago.
- **A API continua sendo um monólito**, agora em um servidor sempre ligado. As tarefas automáticas e o tempo real funcionam como em desenvolvimento.
- **O servidor não abre portas para a API.** O túnel sai do servidor para a Cloudflare. A API só aceita requisições com a chave do Worker (`PROXY_SECRET`) e usa o IP do visitante enviado por ele.
- **Se a API cair, o site continua no ar**, e o app mostra um aviso.

| Arquivo | Função |
| --- | --- |
| `wrangler.jsonc` e `worker/index.mjs` | Entrega as páginas e encaminha `/api/*` |
| `scripts/build-web.mjs` | Junta o site e a plataforma em `dist-web` |
| `lumina-backend/Dockerfile` | Imagem da API, para ARM ou x86 |
| `deploy/oracle/` | API e túnel em Docker Compose, e o modelo do `.env` |

## Limites e custos

| Serviço | Plano grátis | Quando acaba |
| --- | --- | --- |
| Cloudflare, arquivos | [Grátis e sem limite](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) | — |
| Cloudflare, Worker | 100 mil requisições por dia, até 21h de Brasília. Contam a API e as páginas da plataforma abertas direto (`/login`, `/app/...`) | `/api/*` responde 429 até a virada. Plano pago: a partir de US$ 5/mês |
| Cloudflare, envio | Até 100 MB por requisição. O maior da Lumina é 36 MB | — |
| Workers VPC | Grátis [durante o beta](https://developers.cloudflare.com/workers-vpc/) | O preço depois do beta não foi confirmado |
| Oracle Always Free | [Até 2 OCPUs e 12 GB (ARM)](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) | Pode faltar vaga, e máquinas ociosas podem ser retomadas |
| Supabase Free | 500 MB (a Lumina usava 34 MB em 30/11/2026) | Pausa após uma semana sem uso e não inclui backup automático |

- **Custos à parte:** domínio, caixa de e-mail (confira o plano), IA, busca e pagamentos.
- **Antes de vender, leia os [termos da Cloudflare](https://www.cloudflare.com/terms/).** A documentação consultada não proíbe uso comercial, mas o contrato não foi verificado. Usuários citam uma restrição a coletar dados de cartão em sites no plano grátis. A Lumina não tem campos de cartão; o pagamento usa um link do Asaas.
- **Oracle:** a máquina pode ser retomada se, por 7 dias, a CPU (em 95% do tempo), a rede **e** a memória (no ARM) ficarem abaixo de 20%. Não escolha mais memória do que precisa. Guarde os dados do `.env` e do `api.env` em um gerenciador de senhas, para recriar o servidor em outro lugar.
- **Com alunos pagantes**, prefira uma hospedagem paga em São Paulo e um banco com backup automático. O mesmo Docker Compose funciona em outro servidor Linux com Docker. A Fly.io pode usar a mesma imagem, mas precisa de outra configuração.

## Passo a passo

Faça nesta ordem. **Nunca coloque chaves, tokens ou o endereço do banco no GitHub, em conversas ou em prints.**

### 1. Banco

Faça um backup. Aplique as migrations **pelo seu computador**, usando a porta **5432**. Confira antes se o `.env` aponta para o banco certo. Se ele usar a 6543, coloque a 5432 em `DIRECT_URL`:

```powershell
npm --prefix lumina-backend run prisma:migrate:deploy
```

Na API, use o **Transaction pooler, porta 6543**. A 5432 aceita no máximo **15 conexões**. Em 30/11/2026, uma queda de rede deixou todas presas por mais de 10 minutos (`EMAXCONNSESSION`). No mesmo dia, a 6543 passou em testes de leitura, de gravação e com 60 comparações ao mesmo tempo.

### 2. Cloudflare: site e app

1. Crie a conta e ative a verificação em duas etapas. Em **Workers & Pages**, crie um Worker a partir do repositório do GitHub. Os nomes no painel podem mudar.
2. Configure:
   - **Nome:** `lumina`, igual ao do `wrangler.jsonc`
   - **Diretório raiz:** a raiz do repositório
   - **Comando de build:** `npm run build:web -- --install`
   - **Comando de deploy:** `npx wrangler deploy`
   - **Branch de produção:** `main`. **Desligue os builds das outras branches**, para uma versão de teste não usar a API real
   - **Variáveis de build:** `NODE_VERSION` = `24` (confira a versão no log). Opcionais: `VITE_SITE_URL`, com o endereço completo do site, e `VITE_CONTACT_EMAIL`. Todas as `VITE_*` ficam públicas; nunca as use para segredos
3. Publique. O site e o app devem abrir no endereço `.workers.dev`. **Até a API estar ligada, `/api/health` responde 503.** Isso é normal.
4. Gere um valor aleatório e cadastre-o como **segredo** do Worker, com o nome `PROXY_SECRET` (nas variáveis de execução, e não nas de build). Guarde-o para usar na Oracle:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use o mesmo comando para criar **outros dois valores**: `JWT_SECRET` e `JWT_REFRESH_SECRET`. Não reaproveite os de desenvolvimento. `JWT_SECRET` também assina os convites e os links de descadastro: ao trocá-lo, os antigos deixam de funcionar.

### 3. Oracle: servidor

1. No cadastro, confirme que a região principal pode ser **São Paulo** (`sa-saopaulo-1`). As máquinas grátis só podem ser criadas nela. **Confira se a região pode ser trocada depois; em geral, não pode.** O cadastro pode pedir um cartão. Verifique se cada item está marcado como *Always Free* e crie um alerta de gastos.
2. Crie uma máquina **VM.Standard.A1.Flex** com Ubuntu. Comece com **1 OCPU e 4 GB**, meça o uso e ajuste. Se não houver vaga, tente outro horário.
3. Entre só com **chave SSH**. No firewall da Oracle, libere a porta **22 apenas para o seu IP**. **Não abra as portas 80, 443 ou 3001.** O servidor precisa de saída para a internet.
4. Instale o Docker e o Compose (2.24 ou mais novo) pelo [guia oficial para Ubuntu](https://docs.docker.com/engine/install/ubuntu/). Ative também as atualizações automáticas de segurança do Ubuntu.

### 4. Túnel

Na Cloudflare, crie **um túnel** e copie só o token. O Docker Compose já roda o `cloudflared`, então não o instale no servidor. Depois, escolha **uma** forma de ligar o Worker à API:

**A. Workers VPC (recomendado para começar).** Funciona sem domínio próprio, e a API não recebe endereço público. **Está em beta** e pode mudar.

1. Em *Workers VPC*, crie o túnel e depois um **serviço HTTP** nesse túnel, com host `api` e porta HTTP `3001`. `api` é o nome da API na rede do Docker.
2. Copie o **id do serviço** para `vpc_services`, no `wrangler.jsonc`, e ative essa linha como o arquivo explica. O id não é uma senha. Envie a mudança ao GitHub para publicar de novo.

**B. Endereço no túnel.** Precisa de um domínio na Cloudflare.

1. No túnel, crie um endereço, como `origem.SEU-DOMINIO`, que aponte para `http://api:3001`. Ele é público, mas a API recusa quem não tem a chave.
2. No Worker, cadastre a variável de execução `API_ORIGIN` como `https://origem.SEU-DOMINIO`, sem barra no fim. Deixe `vpc_services` desativado, porque ele tem prioridade.

**Não use túneis temporários (`trycloudflare.com`) em produção.**

### 5. Ligar a API

No servidor:

```bash
git clone https://github.com/devjoaopedr0/LUMINA.git
cd LUMINA/deploy/oracle
cp .env.example .env
touch api.env
chmod 600 .env api.env
nano .env
docker compose up -d --build
docker compose ps
```

- **`.env`:** preencha todos os campos obrigatórios. `SITE_URL` é o endereço do passo 2 e `PROXY_SECRET` é **igual** ao do Worker. No Google, cadastre o retorno `SITE_URL/api/auth/google/callback`. As credenciais do Google são obrigatórias para a API iniciar.
- **`api.env`:** é opcional. Use os mesmos nomes de `lumina-backend/.env.example` para IA, busca e e-mails. Se algum valor tiver `$` ou `#`, coloque-o entre aspas simples. **Não copie o `.env` inteiro do seu computador.** Deixe o Asaas de fora até fazer todos os testes e a revisão jurídica. **As chaves de e-mail ativam envios reais:** leia [EMAILS.md](EMAILS.md) antes.
- Em `docker compose ps`, a API deve aparecer como `healthy` em cerca de 1 minuto. Se não aparecer, veja os logs: `docker compose logs --tail=100 api`. Antes de compartilhar qualquer log, procure dados pessoais e segredos.
- **Evite `docker compose config`:** esse comando mostra os segredos na tela.

### 6. Domínio

1. Comece pelo endereço `.workers.dev` e faça toda a conferência abaixo.
2. Para usar `luminaeduapp.com.br`, adicione o domínio na Cloudflare. **Antes de trocar os servidores DNS no Registro.br, copie todos os registros atuais para a Cloudflare, principalmente os de e-mail.** Se faltar algum, a caixa de e-mail pode parar de receber mensagens. Os registros de e-mail devem ficar como *DNS only* (nuvem cinza). Siga o [guia de domínio e DNS](DOMINIO_E_DNS.md).
3. No Worker, adicione `luminaeduapp.com.br` como domínio personalizado. Se usar `www`, redirecione para o endereço principal. Cadastre o novo retorno no Google. Mude `SITE_URL` no servidor e rode `docker compose up -d`. Se usar `VITE_SITE_URL`, atualize-a e publique de novo.
4. Repita a conferência. Depois, desative o endereço `.workers.dev` trocando `workers_dev` para `false` no `wrangler.jsonc` e publicando de novo.

### 7. Conferência

Use uma conta de teste antes de convidar alguém. **Se houver chaves de e-mail no `api.env`, cadastros e pedidos de senha enviam mensagens de verdade.**

- [ ] `SITE/api/health` responde `{"status":"ok"}`. **É o teste mais importante:** confirma a ligação entre Worker, túnel, API e banco
- [ ] `/`, `/login` e `/redefinir-senha` abrem direto e continuam funcionando depois de recarregar
- [ ] Cadastro, login e, se for usar, login com o Google
- [ ] Um PDF grande em Materiais: enviar, ler o texto e baixar
- [ ] Foto da redação e cartões-resposta em PDF. **O tempo e a memória no ARM ainda não foram medidos**
- [ ] Duas pessoas na mesma sala: a mudança aparece na hora. **O WebSocket pelo Workers VPC não foi confirmado.** Se ele falhar, o app consulta a API a cada 15 s, e essas consultas contam no limite diário
- [ ] O endereço da opção B, aberto direto, responde 403
- [ ] `docker compose restart api`: a API volta sozinha
- [ ] Nos logs, os limites usam o IP do visitante. Teste com duas redes diferentes e poucas requisições
- [ ] Acompanhe por alguns dias as requisições do Worker, a memória (`docker stats`) e o disco

## Variante: API na Vercel em vez da Oracle

Opção em uso nos testes iniciais. O site e o app continuam no Worker; só a API muda de lugar.

```
Navegador ─► Cloudflare (Worker) ─► /api/... ─► Vercel (função) ─► Supabase
```

- **Vercel Hobby é só para uso pessoal, sem fins comerciais.** Com cobranças pelo Asaas, passe para o plano Pro ou para a Oracle. Permite um agendamento por dia e 4,5 MB por requisição: arquivos maiores vão em partes (`/uploads`).
- **Sem socket:** as salas consultam a API a cada 15 s (só com a aba visível). O build do Worker já liga esse modo (`VITE_API_SERVERLESS`, padrão `true`). Ao voltar para a Oracle, defina `VITE_API_SERVERLESS=false` nas variáveis de build do Worker.
- **Tarefas automáticas** (fila de e-mails, avisos, limpezas) rodam junto com as requisições e uma vez por dia pelo agendamento, que chama `/jobs/run` direto com o `CRON_SECRET`. É a única rota que a API aceita sem a chave do Worker.

Passos:

1. Na Vercel, importe o repositório com **Root Directory** `lumina-backend` e **Framework Preset** *Other*. O `lumina-backend/vercel.json` define o resto: instalação, `npm run build:vercel`, região `gru1`, rotas e agendamento.
2. Em *Settings → Environments* (Production), cadastre as variáveis do `lumina-backend/.env.example`. No mínimo: `DATABASE_URL` (pooler na **porta 6543**), `DIRECT_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `PROXY_SECRET` (igual ao do Worker), `CRON_SECRET` (outro valor aleatório), as do Google, `CORS_ORIGIN` e `FRONTEND_URL` com o endereço do site. `LUMINA_SERVERLESS` é ligado pelo próprio `api/index.js`.
3. Publique e copie o endereço de produção (`https://....vercel.app`).
4. No Worker, cadastre a variável de execução `API_ORIGIN` com esse endereço, sem barra no fim, e deixe `vpc_services` desativado.
5. Faça a conferência do passo 7. Aberto direto, o endereço da Vercel responde 403.

## Dia a dia

- **Site e app:** cada merge na `main` publica tudo de novo.
- **API:** faça backup e aplique as migrations novas antes. No servidor, rode `git pull` e, em `deploy/oracle`, `docker compose up -d --build`. A API fica fora do ar por alguns segundos. Se a mudança alterar a API e o app ao mesmo tempo, planeje a ordem para a versão antiga e a nova funcionarem juntas.
- **Voltar uma versão:** no site, use o histórico de versões do Worker. Na API, volte o Git para o commit anterior e rode o Compose de novo. **Isso não desfaz migrations.**
- **Trocar `PROXY_SECRET`:** troque no Worker e no servidor quase ao mesmo tempo e rode `docker compose up -d`. A API responde 403 enquanto as chaves forem diferentes.
- **Backup:** faça cópias regulares do banco, criptografadas e fora do servidor, e teste a restauração.
- **Disco:** builds antigos ocupam espaço. `docker image prune` apaga só imagens sem nome que não estão em uso.

## Problemas comuns

| Sintoma | O que verificar |
| --- | --- |
| `/api/*` responde 503 "indisponível" | Se `PROXY_SECRET` está no Worker, se a ligação (A ou B) foi configurada e se `docker compose ps` mostra a API e o túnel |
| `/api/*` responde 403 "Acesso não permitido" | Se `PROXY_SECRET` é igual no Worker e no servidor |
| A API não fica `healthy` | Se falta alguma variável no log, se o banco está pausado ou se `DATABASE_URL` está errada |
| `EMAXCONNSESSION` | Se a API usa a 6543. Se as conexões da 5432 ficaram presas, espere alguns minutos |
| 429 para muita gente | Se for o limite do Worker, ele volta às 21h. Se for uma escola com um só IP, aumente `RATE_LIMIT_MAX` |
| Build falha na Cloudflare | Se o Node é o 24 e se cada `package.json` combina com o `package-lock.json` |
| O site abre, mas o app usa o endereço errado | Se o build usou `npm run build:web` |

## Se precisar de mais de uma instância

Hoje, use **uma só instância da API**. Para ter mais de uma:
1. Coloque um adaptador Redis no Socket.IO e compartilhe os eventos das salas.
2. Compartilhe os limites que ainda ficam na memória (requisições por IP e ritmo da IA).
3. Deixe as tarefas automáticas em um só processo.

Os limites de código, os pedidos de e-mail e as cotas dos serviços de e-mail já ficam no banco.

## Testar no computador

```powershell
npm run build:web
```

```powershell
npm run test:worker
```

O primeiro comando monta o site e o app; o segundo testa as regras do Worker sem acessar a internet. Para abrir o resultado em http://localhost:8787, sem login:

```powershell
npx wrangler dev --local
```

A API responde 503 até ser configurada. Para usá-la nesse teste, crie o arquivo `.dev.vars` na raiz, que fica fora do Git. Coloque nele `API_ORIGIN=http://localhost:3001` e um `PROXY_SECRET` de teste, com 32 caracteres ou mais. Use o **mesmo valor** no backend só durante o teste, porque ele bloqueia o acesso direto à API.
