-- Reverte 20261207130000_whiteboard_notes. APAGA todos os quadros salvos:
-- exporte a tabela antes (SELECT * FROM whiteboard_notes) se houver uso real.
DROP TABLE IF EXISTS "whiteboard_notes";
DROP TYPE IF EXISTS "whiteboard_kind";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261207130000_whiteboard_notes';
