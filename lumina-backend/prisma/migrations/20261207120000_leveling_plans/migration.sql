-- Plano de recuperação → Nivelamento (12/2026).
-- Só renomeia (tabela, tipo, chave, índices e chaves estrangeiras) e
-- acrescenta as colunas da trilha. Nenhum registro é apagado nem alterado.
ALTER TYPE "recovery_plan_status" RENAME TO "leveling_plan_status";

ALTER TABLE "recovery_plans" RENAME TO "leveling_plans";
ALTER TABLE "leveling_plans" RENAME CONSTRAINT "recovery_plans_pkey" TO "leveling_plans_pkey";
ALTER TABLE "leveling_plans" RENAME CONSTRAINT "recovery_plans_student_id_fkey" TO "leveling_plans_student_id_fkey";
ALTER TABLE "leveling_plans" RENAME CONSTRAINT "recovery_plans_created_by_id_fkey" TO "leveling_plans_created_by_id_fkey";
ALTER INDEX "recovery_plans_student_id_status_idx" RENAME TO "leveling_plans_student_id_status_idx";
ALTER INDEX "recovery_plans_created_by_id_idx" RENAME TO "leveling_plans_created_by_id_idx";

ALTER TABLE "leveling_plans" ADD COLUMN "track_id" UUID;
ALTER TABLE "leveling_plans" ADD COLUMN "track_position" INTEGER;
CREATE INDEX "leveling_plans_track_id_idx" ON "leveling_plans"("track_id");
