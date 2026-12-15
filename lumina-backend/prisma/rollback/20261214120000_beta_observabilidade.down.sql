-- Reverte 20261214120000_beta_observabilidade. Só use junto com a volta do código anterior.
-- ATENÇÃO: apaga os marcos de uso e os feedbacks recebidos, e o custo gravado em cada chamada
-- de IA (o relatório volta a calcular pelos tokens).
DROP TABLE IF EXISTS "feedbacks";
DROP TABLE IF EXISTS "product_events";
ALTER TABLE "ai_usage_events" DROP COLUMN IF EXISTS "cost_usd", DROP COLUMN IF EXISTS "usd_to_brl";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261214120000_beta_observabilidade';
