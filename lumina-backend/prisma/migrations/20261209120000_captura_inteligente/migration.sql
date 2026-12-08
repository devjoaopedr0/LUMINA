-- Captura Inteligente de Questões (docs/CAPTURA_INTELIGENTE.md): páginas da captura,
-- leitura estruturada, imagens no armazenamento de arquivos, contribuição ao banco,
-- resoluções de alunos, votos e denúncias. Reverter: prisma/rollback/20261209120000_captura_inteligente.down.sql
-- CreateEnum
CREATE TYPE "contribution_status" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'NEEDS_CORRECTION', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "solution_status" AS ENUM ('PUBLISHED', 'HIDDEN', 'REMOVED');

-- CreateEnum
CREATE TYPE "report_status" AS ENUM ('OPEN', 'RESOLVED', 'DISMISSED');

-- AlterEnum


ALTER TYPE "QuestionScanStatus" ADD VALUE 'UPLOADED';
ALTER TYPE "QuestionScanStatus" ADD VALUE 'NEEDS_REVIEW';

-- AlterTable
ALTER TABLE "question_scan_uploads" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "processing_started_at" TIMESTAMP(3),
ADD COLUMN     "source_json" JSONB,
ALTER COLUMN "fileUrl" SET DEFAULT '';

-- AlterTable
ALTER TABLE "question_scan_processings" ADD COLUMN     "content_json" JSONB,
ADD COLUMN     "model" VARCHAR(160),
ADD COLUMN     "prompt_version" VARCHAR(40);

-- AlterTable
ALTER TABLE "question_assets" ADD COLUMN     "kind" VARCHAR(20) NOT NULL DEFAULT 'FIGURE',
ADD COLUMN     "position" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "storage_key" VARCHAR(300),
ALTER COLUMN "data" DROP NOT NULL;

-- CreateTable
CREATE TABLE "question_scan_images" (
    "id" UUID NOT NULL,
    "upload_id" UUID NOT NULL,
    "page_order" INTEGER NOT NULL,
    "storage_key" VARCHAR(300) NOT NULL,
    "mime_type" VARCHAR(40) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_scan_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_contributions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "bank_question_id" UUID,
    "status" "contribution_status" NOT NULL DEFAULT 'PENDING_REVIEW',
    "source_kind" VARCHAR(20) NOT NULL,
    "source_declaration" JSONB NOT NULL,
    "rights_basis" VARCHAR(30) NOT NULL,
    "duplicates_json" JSONB,
    "reviewer_id" UUID,
    "review_note" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "question_contributions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_solutions" (
    "id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "method" VARCHAR(120),
    "whiteboard" JSONB,
    "status" "solution_status" NOT NULL DEFAULT 'PUBLISHED',
    "helpful_count" INTEGER NOT NULL DEFAULT 0,
    "report_count" INTEGER NOT NULL DEFAULT 0,
    "moderated_by_id" UUID,
    "moderation_note" TEXT,
    "edited_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "question_solutions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_solution_revisions" (
    "id" UUID NOT NULL,
    "solution_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "method" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_solution_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_solution_votes" (
    "solution_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_solution_votes_pkey" PRIMARY KEY ("solution_id","user_id")
);

-- CreateTable
CREATE TABLE "question_solution_images" (
    "id" UUID NOT NULL,
    "solution_id" UUID NOT NULL,
    "storage_key" VARCHAR(300) NOT NULL,
    "mime_type" VARCHAR(40) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_solution_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_reports" (
    "id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "solution_id" UUID,
    "question_id" UUID,
    "reason" VARCHAR(20) NOT NULL,
    "details" TEXT,
    "status" "report_status" NOT NULL DEFAULT 'OPEN',
    "resolved_by_id" UUID,
    "resolution_note" TEXT,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "question_scan_images_upload_id_page_order_idx" ON "question_scan_images"("upload_id", "page_order");

-- CreateIndex
CREATE INDEX "question_scan_images_sha256_idx" ON "question_scan_images"("sha256");

-- CreateIndex
CREATE INDEX "question_contributions_question_id_idx" ON "question_contributions"("question_id");

-- CreateIndex
CREATE INDEX "question_contributions_status_created_at_idx" ON "question_contributions"("status", "created_at");

-- CreateIndex
CREATE INDEX "question_contributions_bank_question_id_idx" ON "question_contributions"("bank_question_id");

-- CreateIndex
CREATE INDEX "question_contributions_user_id_created_at_idx" ON "question_contributions"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "question_solutions_question_id_status_helpful_count_idx" ON "question_solutions"("question_id", "status", "helpful_count");

-- CreateIndex
CREATE INDEX "question_solutions_user_id_created_at_idx" ON "question_solutions"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "question_solution_revisions_solution_id_created_at_idx" ON "question_solution_revisions"("solution_id", "created_at");

-- CreateIndex
CREATE INDEX "question_solution_images_solution_id_idx" ON "question_solution_images"("solution_id");

-- CreateIndex
CREATE INDEX "content_reports_status_created_at_idx" ON "content_reports"("status", "created_at");

-- CreateIndex
CREATE INDEX "content_reports_solution_id_idx" ON "content_reports"("solution_id");

-- CreateIndex
CREATE INDEX "content_reports_question_id_idx" ON "content_reports"("question_id");

-- CreateIndex
CREATE INDEX "content_reports_reporter_id_created_at_idx" ON "content_reports"("reporter_id", "created_at");

-- AddForeignKey
ALTER TABLE "question_scan_images" ADD CONSTRAINT "question_scan_images_upload_id_fkey" FOREIGN KEY ("upload_id") REFERENCES "question_scan_uploads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_contributions" ADD CONSTRAINT "question_contributions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_contributions" ADD CONSTRAINT "question_contributions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_contributions" ADD CONSTRAINT "question_contributions_bank_question_id_fkey" FOREIGN KEY ("bank_question_id") REFERENCES "questions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_contributions" ADD CONSTRAINT "question_contributions_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_solutions" ADD CONSTRAINT "question_solutions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_solutions" ADD CONSTRAINT "question_solutions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_solutions" ADD CONSTRAINT "question_solutions_moderated_by_id_fkey" FOREIGN KEY ("moderated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_solution_revisions" ADD CONSTRAINT "question_solution_revisions_solution_id_fkey" FOREIGN KEY ("solution_id") REFERENCES "question_solutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_solution_votes" ADD CONSTRAINT "question_solution_votes_solution_id_fkey" FOREIGN KEY ("solution_id") REFERENCES "question_solutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_solution_votes" ADD CONSTRAINT "question_solution_votes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_solution_images" ADD CONSTRAINT "question_solution_images_solution_id_fkey" FOREIGN KEY ("solution_id") REFERENCES "question_solutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_solution_id_fkey" FOREIGN KEY ("solution_id") REFERENCES "question_solutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A API acessa o banco direto; isto fecha as tabelas na API pública do Supabase.
ALTER TABLE "question_scan_images" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "question_contributions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "question_solutions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "question_solution_revisions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "question_solution_votes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "question_solution_images" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "content_reports" ENABLE ROW LEVEL SECURITY;
