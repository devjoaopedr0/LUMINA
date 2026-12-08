-- Reverte 20261209120000_captura_inteligente. Só use junto com a volta do código anterior.
-- ATENÇÃO: apaga contribuições, resoluções, votos, denúncias e o registro das páginas
-- capturadas (os arquivos no armazenamento ficam órfãos: apague a pasta captures/ do bucket).
-- Imagens de questão guardadas só no armazenamento (data nulo) são apagadas antes:
DELETE FROM "question_assets" WHERE "data" IS NULL;
ALTER TABLE "question_assets" ALTER COLUMN "data" SET NOT NULL;
ALTER TABLE "question_assets" DROP COLUMN IF EXISTS "kind", DROP COLUMN IF EXISTS "position", DROP COLUMN IF EXISTS "storage_key";

DROP TABLE IF EXISTS "content_reports";
DROP TABLE IF EXISTS "question_solution_images";
DROP TABLE IF EXISTS "question_solution_votes";
DROP TABLE IF EXISTS "question_solution_revisions";
DROP TABLE IF EXISTS "question_solutions";
DROP TABLE IF EXISTS "question_contributions";
DROP TABLE IF EXISTS "question_scan_images";
DROP TYPE IF EXISTS "report_status";
DROP TYPE IF EXISTS "solution_status";
DROP TYPE IF EXISTS "contribution_status";

ALTER TABLE "question_scan_processings" DROP COLUMN IF EXISTS "content_json", DROP COLUMN IF EXISTS "model", DROP COLUMN IF EXISTS "prompt_version";
-- Capturas nos estados novos voltam a PENDING/COMPLETED antes de recriar o tipo.
UPDATE "question_scan_uploads" SET "status" = 'PENDING' WHERE "status" = 'UPLOADED';
UPDATE "question_scan_uploads" SET "status" = 'COMPLETED' WHERE "status" = 'NEEDS_REVIEW';
ALTER TABLE "question_scan_uploads" DROP COLUMN IF EXISTS "attempts", DROP COLUMN IF EXISTS "processing_started_at", DROP COLUMN IF EXISTS "source_json";
ALTER TABLE "question_scan_uploads" ALTER COLUMN "fileUrl" DROP DEFAULT;
ALTER TABLE "question_scan_uploads" ALTER COLUMN "status" DROP DEFAULT;
ALTER TYPE "QuestionScanStatus" RENAME TO "QuestionScanStatus_old";
CREATE TYPE "QuestionScanStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');
ALTER TABLE "question_scan_uploads" ALTER COLUMN "status" TYPE "QuestionScanStatus" USING ("status"::text::"QuestionScanStatus");
ALTER TABLE "question_scan_uploads" ALTER COLUMN "status" SET DEFAULT 'PENDING';
DROP TYPE "QuestionScanStatus_old";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261209120000_captura_inteligente';
