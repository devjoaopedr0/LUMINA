-- Reverte 20261228120000_ai_usage_operacoes. Só use junto com a volta do código anterior.
-- ATENÇÃO: apaga a categoria, o identificador de operação e o desfecho de cada tentativa
-- gravados em ai_usage_events (os tokens e custos continuam).
DROP INDEX IF EXISTS "ai_usage_events_category_created_at_idx";
DROP INDEX IF EXISTS "ai_usage_events_operation_id_idx";
ALTER TABLE "ai_usage_events"
DROP COLUMN IF EXISTS "status",
DROP COLUMN IF EXISTS "operation_id",
DROP COLUMN IF EXISTS "category";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261228120000_ai_usage_operacoes';
