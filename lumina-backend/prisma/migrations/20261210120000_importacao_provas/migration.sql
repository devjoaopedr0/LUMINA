-- Importação de provas em PDF (docs/IMPORTACAO_PROVAS.md).
-- Só acrescenta colunas: nada existente muda ou é apagado.
ALTER TABLE "exam_paper_pages" ADD COLUMN "read_status" VARCHAR(20) NOT NULL DEFAULT 'PENDING';
ALTER TABLE "exam_paper_pages" ADD COLUMN "read_error" TEXT;
ALTER TABLE "exam_paper_pages" ADD COLUMN "read_json" JSONB;
ALTER TABLE "exam_paper_pages" ADD COLUMN "read_at" TIMESTAMP(3);
