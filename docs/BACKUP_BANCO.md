# Backup do banco

O plano gratuito do Supabase não inclui backup automático. O script
`lumina-backend/scripts/backup-banco.mjs` gera uma cópia criptografada do banco
e, em seguida, testa a restauração num banco temporário.

## Fazer um backup

Na pasta `lumina-backend`, com o `.env` configurado:

```
node scripts/backup-banco.mjs fazer
```

O script:

1. pede uma senha (mínimo de 12 caracteres), que não aparece na tela nem fica gravada;
2. copia todas as tabelas de `public` numa transação `READ ONLY`, com uma foto única do banco;
3. grava `lumina-AAAA-MM-DD-HHhMM.luminabk` em `LUMINA-backups`, ao lado da pasta do repositório (para mudar: `--pasta` ou `BACKUP_DIR`);
4. restaura a cópia num Postgres temporário (PGlite), confere cada tabela linha por linha e a estrutura, e apaga o temporário.

**Sem a senha, ninguém abre o arquivo.** Guarde-a separada do backup e leve uma
cópia do arquivo para fora do computador (pendrive ou nuvem). Nunca coloque
backups no repositório: eles têm dados pessoais.

## Conferir ou restaurar

```
node scripts/backup-banco.mjs testar CAMINHO.luminabk
node scripts/backup-banco.mjs restaurar CAMINHO.luminabk
```

`restaurar` grava no banco indicado em `RESTAURAR_EM_URL` e só aceita um banco
**sem tabelas**: ele nunca apaga dados. Use a porta 5432 (sessão), não a 6543.
Num projeto novo do Supabase, restaure antes de rodar as migrations.

## O que não entra

- **Arquivos do armazenamento** (bucket `lumina-privado`: fotos de redações e
  páginas de provas). O banco guarda só o endereço deles.
- Esquemas internos do Supabase (`auth`, `storage`, `realtime`, `vault`). O login
  da Lumina fica em `public` e está incluído.
- A função `rls_auto_enable`, que em produção liga a proteção por linha em tabelas
  novas e não está nas migrations. Num projeto novo, confira se ela existe.
- Segredos do `.env` e das hospedagens.

## Detalhes técnicos

- Arquivo: gzip criptografado com AES-256-GCM; a chave vem da senha por scrypt.
  Arquivo alterado ou cortado é recusado antes de qualquer gravação.
- A estrutura é recriada pelas migrations, que vão dentro do arquivo. Se o banco
  tiver uma migration que não está na pasta, o script para e avisa.
- A proteção de acesso por linha (RLS) é reaplicada tabela por tabela: em produção ela
  está ligada em todas, e as migrations sozinhas não a ligam em todas.
- Teste: `src/database/backup-banco.spec.ts`, só com bancos temporários. O COPY de
  entrada do comando `restaurar` foi testado contra o PGlite, não contra um
  projeto novo do Supabase.

Ensaio de 27/12/2026 com o banco real (só leitura, cópia descartada): 131 tabelas e
162.798 linhas iguais depois de restauradas; arquivo de 195 MB, em cerca de 2 minutos e meio.
