# Auditoria de dados de teste e demonstração

Feita em 07/12/2026, só com leitura (transação `READ ONLY`). **Nenhum registro foi apagado ou alterado.**

## Como refazer

```bash
cd lumina-backend && node scripts/auditoria-dados.mjs
```

O script classifica usuários, instituições, turmas, grupos, questões suspeitas, interessados (`/interesse`) e pedidos de teste. As categorias são:

- **oficial**;
- **oficial (sistema)**;
- **teste**;
- **demonstração**;
- **não verificado**.

A relação completa, com e-mails e contagens de uso, fica em `lumina-backend/.auditoria-dados/auditoria-<data>.json`. A pasta fica fora do git porque contém dados pessoais.

## Critérios

A classificação usa o domínio do e-mail, não a aparência do nome:

| Categoria | Regra |
| --- | --- |
| teste | `@lumina.dev` (inclui as 7 contas documentadas em `USUARIOS_DE_TESTE.md`) |
| demonstração | `@demo.lumina.dev` e `demo@lumina.app` |
| oficial (sistema) | `admin@lumina.app` (gestor do banco de questões) e a instituição "Lumina" (`banco@lumina.app`) |
| não verificado | outros `@lumina.app`, ou nome ou e-mail com "teste", "demo", "example" e afins |
| oficial | o restante |

Duas regras de herança:

- a turma tem a categoria da escola;
- o espaço pessoal "Turmas de &lt;e-mail&gt;" tem a categoria do professor.

## Resultado de 07/12/2026

### Usuários (64)

| Categoria | Qtde. | Detalhe | Decisão |
| --- | --- | --- | --- |
| oficial | 1 | conta criada hoje com e-mail pessoal | manter |
| oficial (sistema) | 1 | `admin@lumina.app`, autor de 338 questões do banco | manter |
| teste | 7 | contas documentadas (`*.teste@lumina.dev`) | **manter** (decisão do usuário) |
| teste | 14 | 13 contas `qa.*+<número>@lumina.dev` de 21 e 27/09, mais `visual.busca@lumina.dev` (2 questões criadas). Nenhuma tem tentativas, entregas ou redações | **candidatas à remoção**, aguardando aprovação |
| demonstração | 30 | "Colégio Horizonte (demonstração)", com 128 entregas e 24 tentativas geradas pelo `seed:demo-pitch` | manter enquanto a demo for usada; remover só com aprovação |
| não verificado | 8 | `@lumina.app` numeradas de 23/09 (`validacao.inst.090023`, `prof.validacao.090417`, `dir/prof/aluno.091041`, `dir/prof/aluno.091145`). Nomes "Valida", nenhum uso | **aguardando validação**: parecem validações automáticas, mas usam o domínio oficial |
| não verificado | 3 | e-mails `@example.com` (domínio reservado, não recebe e-mail) de 19/09 e 31/10, nomes "Usuário Teste", "Teste Scanner" e "Outro Aluno". Uma delas tem 4 entregas e 1 redação | **aguardando validação**: quase certamente teste |

### Instituições (11)

| Categoria | Instituições |
| --- | --- |
| oficial (sistema) | Lumina (banco de questões) |
| teste | Escola Teste Lumina (mantida); Escola QA 1789942526; Escola QA2 1789943855; Escola Browser QA; espaços pessoais de `qa.professor+…` e de `professor.teste` |
| não verificado | Escola Alfa de Teste 090023; Escola Beta 091041; Escola Beta 091145 |
| demonstração | Colégio Horizonte (demonstração) |

### Turmas (11)

- 6 são de teste;
- 3 aguardam validação (as das escolas Alfa e Beta);
- 2 são de demonstração (3º A e 3º B do Colégio Horizonte).

### Sem achados

- grupos de estudo;
- questões com enunciado de teste ("lorem ipsum", "questão de teste");
- interessados;
- pedidos de teste grátis.

## O que foi excluído

Nada. Nenhuma exclusão foi feita.

## Antes de excluir

1. O usuário aprova a lista: as 14 contas de teste QA e, se confirmar, as 11 "não verificadas".
2. Backup das linhas afetadas. A forma recomendada é um `pg_dump --data-only` filtrado, ou um export JSON por `privacy/account-data.ts`, que já lista todas as tabelas de cada usuário. Guardar fora do repositório.
3. Excluir pelo mesmo caminho da exclusão de conta da LGPD, que apaga em cascata. As escolas de teste vão junto com o diretor dono.
4. Rodar o script de novo e comparar.

## Prevenção

O que já está em vigor:

- **Domínios reservados**: contas de teste e de demonstração usam `lumina.dev`, `demo.lumina.dev` ou os domínios da RFC 2606 (`example.com`, `.test`, `.invalid`), para que a auditoria as reconheça sem adivinhar.
- **API de produção**: com `NODE_ENV=production`, `POST /auth/register` recusa e-mails nesses domínios ("Use um e-mail real para criar a conta"). A exceção é `LUMINA_ALLOW_TEST_DATA=1`, que não deve ser usada na produção. O código fica em `src/common/test-data.ts`.
- **Seeds**: `seed:test-users` e `seed:demo-pitch` param se `LUMINA_ALLOW_TEST_DATA=1` não estiver definida e sempre recusam `NODE_ENV=production`. Isso importa porque o `.env` de desenvolvimento aponta para o banco de produção: o seed exige um passo consciente.
- **Testes**: `src/common/test-data.spec.ts` e um caso novo em `auth.service.spec.ts`.

Para fazer:

- **Validações manuais**: nas que criam contas, usar `@lumina.dev`, nunca `@lumina.app`. Foi a falta dessa regra que gerou as 8 contas "não verificadas".
- **Banco de desenvolvimento separado**: é a recomendação mais forte. Ver `docs/PENDENCIAS.md`.
