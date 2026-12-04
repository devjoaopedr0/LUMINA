-- Teste grátis de 1 mês: nova origem de assinatura e a tabela dos pedidos.
ALTER TYPE "SubscriptionSource" ADD VALUE 'TRIAL';

-- Sem chave estrangeira: o pedido fica registrado mesmo se a conta for excluída.
CREATE TABLE "trial_requests" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "first_name" VARCHAR(60) NOT NULL,
    "last_name" VARCHAR(60) NOT NULL,
    "role" VARCHAR(20) NOT NULL,
    "subject" VARCHAR(60),
    "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    "consent" JSONB NOT NULL,
    "source" VARCHAR(40) NOT NULL,
    "user_id" UUID,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "trial_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "trial_requests_email_key" ON "trial_requests"("email");
CREATE INDEX "trial_requests_status_created_at_idx" ON "trial_requests"("status", "created_at");

-- A API acessa o banco direto; isto fecha a tabela na API pública do Supabase.
ALTER TABLE "trial_requests" ENABLE ROW LEVEL SECURITY;
