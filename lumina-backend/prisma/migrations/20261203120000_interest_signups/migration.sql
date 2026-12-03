-- Interessados que deixaram o contato pelo QR code, antes de criar conta.
-- Sem chave estrangeira: não são usuários. Um registro por e-mail.
CREATE TABLE "interest_signups" (
    "id" UUID NOT NULL,
    "role" VARCHAR(20) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "data" JSONB NOT NULL,
    "source" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "interest_signups_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "interest_signups_email_key" ON "interest_signups"("email");
CREATE INDEX "interest_signups_created_at_idx" ON "interest_signups"("created_at");

-- A API acessa o banco direto; isto fecha a tabela na API pública do Supabase.
ALTER TABLE "interest_signups" ENABLE ROW LEVEL SECURITY;
