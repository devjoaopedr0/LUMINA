-- Desfaz 20261228120000_cadastro_em_etapas (cadastros pela metade passam a valer como concluídos).
ALTER TABLE "users" DROP COLUMN IF EXISTS "signup_step";
