-- Reverte 20261207120000_leveling_plans (Nivelamento → Plano de recuperação).
-- Só use junto com a volta do código anterior. Apaga as colunas da trilha
-- (track_id, track_position): as trilhas montadas viram planos avulsos.
DROP INDEX IF EXISTS "leveling_plans_track_id_idx";
ALTER TABLE "leveling_plans" DROP COLUMN IF EXISTS "track_position";
ALTER TABLE "leveling_plans" DROP COLUMN IF EXISTS "track_id";

ALTER INDEX "leveling_plans_created_by_id_idx" RENAME TO "recovery_plans_created_by_id_idx";
ALTER INDEX "leveling_plans_student_id_status_idx" RENAME TO "recovery_plans_student_id_status_idx";
ALTER TABLE "leveling_plans" RENAME CONSTRAINT "leveling_plans_created_by_id_fkey" TO "recovery_plans_created_by_id_fkey";
ALTER TABLE "leveling_plans" RENAME CONSTRAINT "leveling_plans_student_id_fkey" TO "recovery_plans_student_id_fkey";
ALTER TABLE "leveling_plans" RENAME CONSTRAINT "leveling_plans_pkey" TO "recovery_plans_pkey";
ALTER TABLE "leveling_plans" RENAME TO "recovery_plans";
ALTER TYPE "leveling_plan_status" RENAME TO "recovery_plan_status";

DELETE FROM "_prisma_migrations" WHERE migration_name = '20261207120000_leveling_plans';
