# Pendências da Lumina

Atualizado em 05/12/2026, em ordem de prioridade. Situação em produção: site, app e API no ar em `https://luminaeduapp.com.br`. `/api/health` responde 200. A Vercel direta recusa quem não passa pelo Worker. Já feitos: login com Google, DNS do Resend, teste grátis (PR #59) e acesso por perfil (PR #60).

## P0 — Feito em 05/12/2026

Remetente dos e-mails, DMARC único (conferido no DNS: `p=reject; adkim=r; aspf=r; pct=100`) e senha do banco antigo.

## P1 — Configuração

| # | Item | Situação |
|---|---|---|
| 4 | ~~Limpar variáveis da Vercel~~ | Feito. |
| 5 | ~~`VITE_SITE_URL` no build do site~~ | Feito. |
| 6 | **Builds de branch na Cloudflare** | Pendente. Builds de branches que não são a `main` falham. Desligar ou trocar o comando. |
| 7 | **Login real com Google** | Pendente. Entrar uma vez com uma conta Google de verdade para confirmar o fluxo completo. |

## P2 — Antes de abrir para o público

| # | Item | Situação |
|---|---|---|
| 8 | Política de Privacidade e responsável nos Termos | Você resolve depois. O texto já cita a lista de interessados e o teste grátis; falta `LEGAL_ENTITY` em `lumina-app/src/content/legal.ts` e a revisão jurídica. |
| 9 | **Caixa `contato@luminaeduapp.com.br`** | Pelo Cloudflare Email Routing (grátis): encaminha para o seu e-mail. Trocar o MX nulo pelos MX da Cloudflare e editar o SPF da raiz. |
| 10 | ~~Endereço `.workers.dev`~~ | Desligado no `wrangler.jsonc` (`workers_dev: false`); vale no próximo deploy. |

## P3 — Antes de cobrar

| # | Item | Depende de |
|---|---|---|
| 11 | Cobrança real (Asaas) | Conta, chaves, preços e teste no sandbox. A Vercel Hobby só permite uso não comercial: para cobrar, passar para o plano Pro ou mudar a API de lugar. |

## P4 — Funcionalidades (desenvolvimento)

Ordem sugerida: primeiro o que o aluno usa todo dia e não depende de decisão externa.

| Ordem | Item | Situação |
|---|---|---|
| 1 | ~~52. Metas pessoais do aluno~~ | **Feito em 05/12/2026** (PR #61). |
| 2 | ~~35. Modo revisão de véspera~~ | **Feito em 05/12/2026** (`/app/vespera`). Em 06/12/2026 ganhou o calendário de provas: o aluno marca vestibulares do catálogo (`lumina-backend/src/exam-calendar/exam-catalog.ts`, data confirmada com link da fonte ou prevista pelo padrão dos anos anteriores) ou uma prova própria; a prova mais próxima escolhe o foco da véspera e as provas aparecem no calendário do cronograma. **Manutenção:** quando uma banca publicar o edital, acrescentar a data em `CONFIRMED`; a prova marcada pelo aluno acompanha sozinha. |
| 3 | ~~36. Estratégia de prova~~ | **Feito em 06/12/2026**: tempo por questão medido no simulado (enunciado na tela, aba ativa) e, no resultado, ritmo, ordem sugerida por acertos por minuto, erros demorados e apressados e queda de acerto por cansaço. |
| 4 | ~~44/45. Gamificação e conquistas~~ | **Feito em 05/12/2026** (`/app/conquistas`): XP, nível, sequência, missões semanais e 15 conquistas pessoais, sem ranking. |
| 5 | 54. PWA e modo offline | Pendente |
| 6 | 46. Desafios entre turmas | Planejado |
| 7 | 53. Painel dos responsáveis | Depende da decisão jurídica sobre consentimento |
| 8 | 62. Marketplace | Fase 4 |

## P5 — Validação com material real

- Fotos reais de redação manuscrita, cartão-resposta impresso e marcado à mão e questões impressas, em 2–3 celulares.
- Calibração da redação (atacar C4 e C2, dois avaliadores).
- Validação docente das 416 habilidades do ENEM sugeridas pela IA.
- Repetir a medição do gabarito sugerido com o modelo de produção.

## P6 — Limpeza

Branches locais antigas que não foram mescladas na `main`: `codex/luminia-chat-dashboard`, `codex/redacao-prompt-v2`, `feat/auth-backend`, `feat/forgot-password` e `refactor/decouple-lumina-app-from-landing`. Conferir e apagar as que não servem mais.
