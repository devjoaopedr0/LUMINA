-- Reverte 20261208120000_banco_multibancas. Só use junto com a volta do código anterior.
-- ATENÇÃO: apaga bancas, exames, aplicações, fases, imagens e histórico das questões,
-- e as colunas novas (tipo, status, gabarito, subitens). Questões de outros formatos
-- (não MULTIPLE_CHOICE) e tentativas sem selected_position precisam ser apagadas antes:
DELETE FROM "question_attempts" WHERE "selected_position" IS NULL;
DELETE FROM "questions" WHERE "type" <> 'MULTIPLE_CHOICE';
ALTER TABLE "question_attempts" ALTER COLUMN "selected_position" SET NOT NULL;
ALTER TABLE "question_attempts" DROP COLUMN IF EXISTS "response", DROP COLUMN IF EXISTS "score";

DROP TABLE IF EXISTS "question_revisions";
DROP TABLE IF EXISTS "question_assets";
ALTER TABLE "exam_papers" DROP COLUMN IF EXISTS "phase_id", DROP COLUMN IF EXISTS "booklet_name", DROP COLUMN IF EXISTS "booklet_color", DROP COLUMN IF EXISTS "language";
DROP TABLE IF EXISTS "exam_phases";
DROP TABLE IF EXISTS "exam_applications";
ALTER TABLE "exams" DROP COLUMN IF EXISTS "series_id";
DROP TABLE IF EXISTS "exam_series";
DROP TABLE IF EXISTS "exam_boards";
ALTER TABLE "questions"
  DROP COLUMN IF EXISTS "type", DROP COLUMN IF EXISTS "status", DROP COLUMN IF EXISTS "answer_status",
  DROP COLUMN IF EXISTS "answer_data", DROP COLUMN IF EXISTS "parent_id", DROP COLUMN IF EXISTS "part_label",
  DROP COLUMN IF EXISTS "source_url", DROP COLUMN IF EXISTS "license", DROP COLUMN IF EXISTS "duplicate_of_id",
  DROP COLUMN IF EXISTS "reviewed_by_id", DROP COLUMN IF EXISTS "reviewed_at", DROP COLUMN IF EXISTS "review_note",
  DROP COLUMN IF EXISTS "published_at";
DROP TYPE IF EXISTS "question_revision_action";
DROP TYPE IF EXISTS "question_answer_status";
DROP TYPE IF EXISTS "question_status";
DROP TYPE IF EXISTS "question_type";
-- Os valores AUTHORED, LICENSED e CONTRIBUTION de question_source_type não podem ser
-- removidos no PostgreSQL sem recriar o tipo; ficam sem uso.
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261208120000_banco_multibancas';
