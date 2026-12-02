-- Registros de acesso (Marco Civil da Internet, art. 15): data, hora e IP,
-- guardados por 6 meses. Sem chave estrangeira: precisam continuar mesmo
-- depois que a conta é excluída.
CREATE TABLE "access_logs" (
    "id" BIGSERIAL NOT NULL,
    "user_id" UUID NOT NULL,
    "ip" VARCHAR(45) NOT NULL,
    "event" VARCHAR(20) NOT NULL,
    "bucket" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "access_logs_pkey" PRIMARY KEY ("id")
);

-- Uso comum entra uma vez por hora, por pessoa e IP; entradas, a cada vez.
CREATE UNIQUE INDEX "access_logs_user_id_ip_event_bucket_key" ON "access_logs"("user_id", "ip", "event", "bucket");
CREATE INDEX "access_logs_created_at_idx" ON "access_logs"("created_at");
CREATE INDEX "access_logs_user_id_created_at_idx" ON "access_logs"("user_id", "created_at");

-- A API acessa o banco direto; isto fecha a tabela na API pública do Supabase.
ALTER TABLE "access_logs" ENABLE ROW LEVEL SECURITY;
