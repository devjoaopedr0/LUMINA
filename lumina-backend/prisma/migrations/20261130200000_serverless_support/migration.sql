-- Contadores compartilhados entre instâncias: limites, cotas de e-mail e tarefas.
CREATE TABLE "shared_counters" (
    "key" VARCHAR(200) NOT NULL,
    "count" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shared_counters_pkey" PRIMARY KEY ("key")
);

-- Arquivos enviados em partes. Temporários: somem depois do uso ou em 30 minutos.
CREATE TABLE "pending_uploads" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "target" VARCHAR(200) NOT NULL,
    "total_bytes" INTEGER NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pending_uploads_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pending_upload_parts" (
    "upload_id" UUID NOT NULL,
    "index" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "pending_upload_parts_pkey" PRIMARY KEY ("upload_id","index")
);

-- Serviço usado na primeira tentativa: a mensagem não troca de serviço depois
-- de uma falha sem resposta, porque poderia chegar duas vezes.
ALTER TABLE "email_messages" ADD COLUMN "provider" VARCHAR(20);

CREATE INDEX "shared_counters_expires_at_idx" ON "shared_counters"("expires_at");
CREATE INDEX "pending_uploads_user_id_created_at_idx" ON "pending_uploads"("user_id", "created_at");
CREATE INDEX "pending_uploads_expires_at_idx" ON "pending_uploads"("expires_at");

ALTER TABLE "pending_uploads" ADD CONSTRAINT "pending_uploads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pending_upload_parts" ADD CONSTRAINT "pending_upload_parts_upload_id_fkey" FOREIGN KEY ("upload_id") REFERENCES "pending_uploads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A API acessa o banco direto e não usa estas permissões. Sem isto, as tabelas
-- novas poderiam ficar abertas na API pública do Supabase.
ALTER TABLE "shared_counters" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pending_uploads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pending_upload_parts" ENABLE ROW LEVEL SECURITY;
