-- Desfaz 20261217120000_campos_multiplos (fica só a primeira trilha e a matéria principal).
ALTER TABLE "user_profiles" ADD COLUMN "study_track" VARCHAR(20);
UPDATE "user_profiles" SET "study_track" = "study_tracks"[1] WHERE cardinality("study_tracks") > 0;
ALTER TABLE "user_profiles" DROP COLUMN "study_tracks";
ALTER TABLE "teacher_profiles" DROP COLUMN "subjects";
