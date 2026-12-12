-- Reverte 20261207140000_ai_usage_events. Apaga o histórico de tokens de IA.
DROP TABLE IF EXISTS "ai_usage_events";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261207140000_ai_usage_events';
