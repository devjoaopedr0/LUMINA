-- Observabilidade e custo da IA por operação (docs/CUSTO_IA.md):
-- categoria (aluno/administração/instituição), identificador da operação e
-- desfecho de cada tentativa. Só acrescenta colunas e índices; as linhas
-- antigas ficam com status OK, sem operação e sem categoria (o relatório deriva
-- a categoria pelo tipo de conta). Reverter: prisma/rollback/20261228120000_ai_usage_operacoes.down.sql

-- AlterTable
ALTER TABLE "ai_usage_events"
ADD COLUMN "category" VARCHAR(20),
ADD COLUMN "operation_id" VARCHAR(64),
ADD COLUMN "status" VARCHAR(10) NOT NULL DEFAULT 'OK';

-- CreateIndex
CREATE INDEX "ai_usage_events_operation_id_idx" ON "ai_usage_events"("operation_id");

-- CreateIndex
CREATE INDEX "ai_usage_events_category_created_at_idx" ON "ai_usage_events"("category", "created_at");
