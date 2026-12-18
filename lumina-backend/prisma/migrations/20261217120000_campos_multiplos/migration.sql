-- Várias trilhas por aluno e várias matérias por professor.
-- A coluna study_track (uma trilha) vira study_tracks (lista); a API que a usava nunca foi ao ar.
ALTER TABLE "user_profiles" ADD COLUMN "study_tracks" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
UPDATE "user_profiles" SET "study_tracks" = ARRAY["study_track"] WHERE "study_track" IS NOT NULL;
ALTER TABLE "user_profiles" DROP COLUMN "study_track";

-- teacher_profiles.subject continua sendo a matéria principal; subjects guarda todas.
ALTER TABLE "teacher_profiles" ADD COLUMN "subjects" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
UPDATE "teacher_profiles" SET "subjects" = ARRAY["subject"];
