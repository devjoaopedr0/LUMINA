-- Cadastro em etapas: onde cada cadastro novo parou.
-- Só acrescenta uma coluna opcional. As contas existentes ficam com NULL, que
-- significa "cadastro concluído": ninguém precisa refazer nada.
ALTER TABLE "users" ADD COLUMN "signup_step" VARCHAR(20);
