-- Beta fechado, Fase 3 (docs/BETA_OBSERVABILIDADE.md): custo da IA gravado por chamada,
-- marcos de uso do produto e feedback dentro do app. Só acrescenta colunas e tabelas.
-- Reverter: prisma/rollback/20261214120000_beta_observabilidade.down.sql
-- AlterTable
ALTER TABLE "ai_usage_events" ADD COLUMN     "cost_usd" DOUBLE PRECISION,
ADD COLUMN     "usd_to_brl" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "product_events" (
    "id" BIGSERIAL NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" UUID,
    "name" VARCHAR(40) NOT NULL,
    "props" JSONB,

    CONSTRAINT "product_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feedbacks" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" UUID,
    "kind" VARCHAR(10) NOT NULL,
    "message" VARCHAR(2000) NOT NULL,
    "page" VARCHAR(200),
    "status" VARCHAR(10) NOT NULL DEFAULT 'NEW',
    "handled_at" TIMESTAMPTZ(3),
    "handled_by_id" UUID,

    CONSTRAINT "feedbacks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_events_name_created_at_idx" ON "product_events"("name", "created_at");

-- CreateIndex
CREATE INDEX "product_events_user_id_created_at_idx" ON "product_events"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "feedbacks_status_created_at_idx" ON "feedbacks"("status", "created_at");

-- CreateIndex
CREATE INDEX "feedbacks_user_id_created_at_idx" ON "feedbacks"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "product_events" ADD CONSTRAINT "product_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feedbacks" ADD CONSTRAINT "feedbacks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feedbacks" ADD CONSTRAINT "feedbacks_handled_by_id_fkey" FOREIGN KEY ("handled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A API acessa o banco direto; isto fecha as tabelas na API pública do Supabase.
ALTER TABLE "product_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "feedbacks" ENABLE ROW LEVEL SECURITY;
