# Pendências da Lumina

Atualizado em 04/12/2026. Situação em produção: site, app e API no ar em `https://luminaeduapp.com.br`. `/api/health` responde 200. A Vercel direta recusa quem não passa pelo Worker.

## 1. Configuração (você faz nos painéis)

| # | Item | Onde | O que fazer |
|---|---|---|---|
| 1 | ~~Login com Google~~ | Vercel e Google Cloud | **Feito em 04/12/2026.** O Google volta para `https://luminaeduapp.com.br/api/auth/google/callback` e aceita o pedido. Falta só um login real com uma conta Google. |
| 2 | **E-mails (Resend)** | Resend, DNS da Cloudflare e Vercel | Adicionar o domínio no Resend e copiar os registros (DKIM `resend._domainkey`, MX e TXT de `send`) para o DNS da Cloudflare. Depois que o domínio for verificado, `RESEND_FROM_EMAIL` passa a usar `@luminaeduapp.com.br`, e então Redeploy. Sem isso, os códigos de verificação, a troca de senha e o acesso de teste não chegam. |
| 3 | **Limpar variáveis da Vercel** | Vercel | Apagar `ASAAS_*`. Desmarcar *Preview* nas chaves sensíveis: `JWT_*`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `OPENAI_API_KEY` e `YOUTUBE_API_KEY`. |
| 4 | **`VITE_SITE_URL` no build do site** | Cloudflare → Worker `lumina` → Builds | Criar a variável comum `VITE_SITE_URL` = `https://luminaeduapp.com.br` e rodar o build de novo. Ela define os links de compartilhamento, o sitemap e o QR. |
| 5 | **Builds de branch na Cloudflare** | Cloudflare → Builds | Builds de branches que não são a `main` falham, porque usam outro comando. Desligar ou trocar o comando. |
| 6 | **Endereço `.workers.dev`** | `wrangler.jsonc` | Depois que o domínio estiver estável, trocar `workers_dev` para `false`. Junto, aposentar o QR temporário. |
| 7 | **Senha do banco antigo** | Supabase antigo | A senha do projeto Supabase antigo ainda aparece no histórico público do Git. Confirmar que o projeto foi apagado ou trocar a senha. |

## 2. Código pronto esperando autorização

| # | Item | Estado |
|---|---|---|
| 8 | **Teste grátis de 1 mês** (`/teste-gratis`, aprovação em `/app/testes`, vagas de fundador desligadas) | Na branch `codex/teste-gratis`, sem commit. Testes passando. A migration `20261203150000_trial_requests` ainda não foi aplicada (é a única pendente). Fazer backup, aplicar, commit, PR e merge. |

## 3. Antes de cobrar ou abrir para o público

| # | Item | Depende de |
|---|---|---|
| 9 | Cobrança real (Asaas) | Conta, chaves, preços, teste no sandbox. A Vercel Hobby só permite uso não comercial: para cobrar, passar para o plano Pro ou mudar a API de lugar. |
| 10 | Responsável e contato nos Termos | Preencher `LEGAL_ENTITY` em `lumina-app/src/content/legal.ts`, nova versão dos Termos e revisão jurídica (menores de idade). |
| 11 | Política de Privacidade | Mencionar a lista de interessados (QR) e os pedidos de teste grátis. |
| 12 | Caixa de entrada `@luminaeduapp.com.br` | O DNS bloqueia o recebimento de e-mail (MX nulo, SPF `-all` e DMARC `reject`). Para ter `contato@`, configurar um provedor de caixa (por exemplo, Zoho) e trocar esses registros. |

## 4. Validação com material real

- Fotos reais de redação manuscrita, cartão-resposta impresso e marcado à mão e questões impressas, em 2–3 celulares.
- Calibração da redação (atacar C4 e C2, dois avaliadores).
- Validação docente das 416 habilidades do ENEM sugeridas pela IA.
- Repetir a medição do gabarito sugerido com o modelo de produção.

## 5. Funcionalidades ainda não feitas (inventário)

| Item | Situação |
|---|---|
| 35. Modo revisão de véspera | Pendente |
| 36. Estratégia de prova | Pendente (falta o tempo por questão no simulado) |
| 44/45. Gamificação e conquistas | Parcial: só existem no Groups. XP, níveis, missões e conquistas pessoais faltam. |
| 46. Desafios entre turmas | Planejado |
| 52. Metas pessoais do aluno | Pendente |
| 53. Painel dos responsáveis | Depende da decisão jurídica sobre consentimento |
| 54. PWA e modo offline | Pendente |
| 62. Marketplace | Fase 4 |

## 6. Limpeza

Branches locais antigas que não foram mescladas na `main`: `codex/luminia-chat-dashboard`, `codex/redacao-prompt-v2`, `feat/auth-backend`, `feat/forgot-password` e `refactor/decouple-lumina-app-from-landing`. Conferir e apagar as que não servem mais.
