-- Quadro branco do aluno (12/2026). Só adições.
-- CreateEnum
CREATE TYPE "whiteboard_kind" AS ENUM ('QUESTION', 'VIDEO');

-- CreateTable
CREATE TABLE "whiteboard_notes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "whiteboard_kind" NOT NULL,
    "question_id" UUID,
    "attempt_id" UUID,
    "video_id" VARCHAR(20),
    "title" VARCHAR(200) NOT NULL,
    "topic_id" UUID,
    "scene" JSONB NOT NULL,
    "timestamps" JSONB NOT NULL DEFAULT '[]',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

CONSTRAINT "whiteboard_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "whiteboard_notes_user_id_updated_at_idx" ON "whiteboard_notes"("user_id", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "whiteboard_notes_user_id_question_id_key" ON "whiteboard_notes"("user_id", "question_id");

-- CreateIndex
CREATE UNIQUE INDEX "whiteboard_notes_user_id_video_id_key" ON "whiteboard_notes"("user_id", "video_id");

-- AddForeignKey
ALTER TABLE "whiteboard_notes" ADD CONSTRAINT "whiteboard_notes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whiteboard_notes" ADD CONSTRAINT "whiteboard_notes_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whiteboard_notes" ADD CONSTRAINT "whiteboard_notes_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "question_attempts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
