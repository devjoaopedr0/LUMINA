-- "Minha LUMINA": aparência, menu, painel e personagem de cada pessoa.
-- Só acrescenta uma tabela. Aplicar ANTES do deploy da API: a exclusão da conta e a cópia dos dados leem esta tabela.
-- Reverter: prisma/rollback/20261228180000_minha_lumina.down.sql
CREATE TABLE "user_preferences" (
    "user_id" UUID NOT NULL,
    "data" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("user_id")
);

ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A API acessa o banco direto; isto fecha a tabela na API pública do Supabase.
ALTER TABLE "user_preferences" ENABLE ROW LEVEL SECURITY;
