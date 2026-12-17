-- Desfaz 20261216120000_trilha_de_estudo (apaga as trilhas escolhidas).
ALTER TABLE "user_profiles" DROP COLUMN IF EXISTS "study_track_other";
ALTER TABLE "user_profiles" DROP COLUMN IF EXISTS "study_track";
