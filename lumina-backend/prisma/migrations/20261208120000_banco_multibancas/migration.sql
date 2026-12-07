-- Banco Multibancas (docs/BANCO_MULTIBANCAS.md).
-- Só acrescenta: tabelas novas, colunas com valor padrão e valores de enum.
-- Nenhum registro é apagado. As questões antigas ficam MULTIPLE_CHOICE e PUBLISHED.
-- selected_position passa a aceitar nulo (formatos sem alternativas).

-- CreateEnum
CREATE TYPE "question_type" AS ENUM ('MULTIPLE_CHOICE', 'TRUE_FALSE', 'SUMMATION', 'NUMERIC', 'SHORT_TEXT', 'DISCURSIVE', 'ESSAY', 'COMPOSITE');

-- CreateEnum
CREATE TYPE "question_status" AS ENUM ('DRAFT', 'IN_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "question_answer_status" AS ENUM ('UNVERIFIED', 'OFFICIAL', 'REVIEWED', 'DISPUTED');

-- CreateEnum
CREATE TYPE "question_revision_action" AS ENUM ('CREATED', 'UPDATED', 'STATUS_CHANGED', 'ANSWER_CHANGED', 'MERGED', 'IMPORTED');

-- AlterEnum


ALTER TYPE "question_source_type" ADD VALUE 'AUTHORED';
ALTER TYPE "question_source_type" ADD VALUE 'LICENSED';
ALTER TYPE "question_source_type" ADD VALUE 'CONTRIBUTION';

-- AlterTable
ALTER TABLE "exam_papers" ADD COLUMN     "booklet_color" VARCHAR(30),
ADD COLUMN     "booklet_name" VARCHAR(80),
ADD COLUMN     "language" VARCHAR(20),
ADD COLUMN     "phase_id" UUID;

-- AlterTable
ALTER TABLE "exams" ADD COLUMN     "series_id" UUID;

-- AlterTable
ALTER TABLE "question_attempts" ADD COLUMN     "response" JSONB,
ADD COLUMN     "score" DOUBLE PRECISION,
ALTER COLUMN "selected_position" DROP NOT NULL;

-- AlterTable
ALTER TABLE "questions" ADD COLUMN     "answer_data" JSONB,
ADD COLUMN     "answer_status" "question_answer_status" NOT NULL DEFAULT 'UNVERIFIED',
ADD COLUMN     "duplicate_of_id" UUID,
ADD COLUMN     "license" VARCHAR(200),
ADD COLUMN     "parent_id" UUID,
ADD COLUMN     "part_label" VARCHAR(10),
ADD COLUMN     "published_at" TIMESTAMP(3),
ADD COLUMN     "review_note" TEXT,
ADD COLUMN     "reviewed_at" TIMESTAMP(3),
ADD COLUMN     "reviewed_by_id" UUID,
ADD COLUMN     "source_url" VARCHAR(500),
ADD COLUMN     "status" "question_status" NOT NULL DEFAULT 'PUBLISHED',
ADD COLUMN     "type" "question_type" NOT NULL DEFAULT 'MULTIPLE_CHOICE';

-- CreateTable
CREATE TABLE "exam_boards" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(40) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "short_name" VARCHAR(40) NOT NULL,
    "website" VARCHAR(300),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "exam_boards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exam_series" (
    "id" UUID NOT NULL,
    "board_id" UUID NOT NULL,
    "slug" VARCHAR(40) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "exam_name" VARCHAR(60) NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "exam_series_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exam_applications" (
    "id" UUID NOT NULL,
    "exam_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exam_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exam_phases" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "date" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exam_phases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_assets" (
    "id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "mime_type" VARCHAR(40) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "alt" VARCHAR(300) NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_revisions" (
    "id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "author_id" UUID,
    "action" "question_revision_action" NOT NULL,
    "changes" JSONB,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "exam_boards_slug_key" ON "exam_boards"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "exam_series_slug_key" ON "exam_series"("slug");

-- CreateIndex
CREATE INDEX "exam_series_board_id_idx" ON "exam_series"("board_id");

-- CreateIndex
CREATE UNIQUE INDEX "exam_applications_exam_id_name_key" ON "exam_applications"("exam_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "exam_phases_application_id_name_key" ON "exam_phases"("application_id", "name");

-- CreateIndex
CREATE INDEX "question_assets_question_id_idx" ON "question_assets"("question_id");

-- CreateIndex
CREATE INDEX "question_revisions_question_id_created_at_idx" ON "question_revisions"("question_id", "created_at");

-- CreateIndex
CREATE INDEX "exam_papers_phase_id_idx" ON "exam_papers"("phase_id");

-- CreateIndex
CREATE INDEX "exams_series_id_idx" ON "exams"("series_id");

-- CreateIndex
CREATE INDEX "questions_status_type_idx" ON "questions"("status", "type");

-- CreateIndex
CREATE INDEX "questions_parent_id_idx" ON "questions"("parent_id");

-- AddForeignKey
ALTER TABLE "exams" ADD CONSTRAINT "exams_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "exam_series"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_duplicate_of_id_fkey" FOREIGN KEY ("duplicate_of_id") REFERENCES "questions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_papers" ADD CONSTRAINT "exam_papers_phase_id_fkey" FOREIGN KEY ("phase_id") REFERENCES "exam_phases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_series" ADD CONSTRAINT "exam_series_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "exam_boards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_applications" ADD CONSTRAINT "exam_applications_exam_id_fkey" FOREIGN KEY ("exam_id") REFERENCES "exams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_phases" ADD CONSTRAINT "exam_phases_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "exam_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_assets" ADD CONSTRAINT "question_assets_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_revisions" ADD CONSTRAINT "question_revisions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_revisions" ADD CONSTRAINT "question_revisions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------- dados iniciais
-- Bancas e exames pedidos na etapa zero.
INSERT INTO "exam_boards" ("id", "slug", "name", "short_name", "website", "updated_at") VALUES
  (gen_random_uuid(), 'inep', 'Instituto Nacional de Estudos e Pesquisas Educacionais Anísio Teixeira', 'INEP', 'https://www.gov.br/inep', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'fuvest', 'Fundação Universitária para o Vestibular', 'Fuvest', 'https://www.fuvest.br', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'uerj-dsea', 'Diretoria de Seleção Acadêmica da UERJ', 'UERJ (DSEA)', 'https://www.vestibular.uerj.br', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'uece-cev', 'Comissão Executiva do Vestibular da UECE', 'UECE (CEV)', 'https://www.uece.br/cev', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'comvest', 'Comissão Permanente para os Vestibulares da UNICAMP', 'Comvest', 'https://www.comvest.unicamp.br', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'vunesp', 'Fundação para o Vestibular da UNESP', 'Vunesp', 'https://www.vunesp.com.br', CURRENT_TIMESTAMP);

INSERT INTO "exam_series" ("id", "board_id", "slug", "name", "exam_name", "updated_at")
SELECT gen_random_uuid(), b."id", v.slug, v.name, v.exam_name, CURRENT_TIMESTAMP
FROM (VALUES
  ('inep', 'enem', 'Exame Nacional do Ensino Médio', 'ENEM'),
  ('fuvest', 'fuvest', 'Vestibular FUVEST (USP)', 'FUVEST'),
  ('uerj-dsea', 'uerj', 'Vestibular Estadual UERJ', 'UERJ'),
  ('uece-cev', 'uece', 'Vestibular UECE', 'UECE'),
  ('comvest', 'unicamp', 'Vestibular UNICAMP', 'UNICAMP'),
  ('vunesp', 'unesp', 'Vestibular UNESP', 'UNESP')
) AS v(board, slug, name, exam_name)
JOIN "exam_boards" b ON b."slug" = v.board;

-- Edições antigas com o mesmo nome do exame passam a pertencer a ele.
UPDATE "exams" e SET "series_id" = s."id"
FROM "exam_series" s
WHERE e."series_id" IS NULL AND upper(e."name") = upper(s."exam_name");

-- Questões que vieram de prova importada com gabarito oficial.
UPDATE "questions" q SET "answer_status" = 'OFFICIAL'
WHERE q."source_type" = 'OFFICIAL'
  AND EXISTS (
    SELECT 1 FROM "exam_paper_questions" epq
    JOIN "exam_papers" p ON p."id" = epq."paper_id"
    WHERE epq."question_id" = q."id" AND p."gabaritoJson" IS NOT NULL
  );
