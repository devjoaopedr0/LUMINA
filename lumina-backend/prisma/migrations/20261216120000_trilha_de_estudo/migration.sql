-- Trilha de estudo escolhida no cadastro (só acrescenta colunas opcionais).
ALTER TABLE "user_profiles" ADD COLUMN "study_track" VARCHAR(20);
ALTER TABLE "user_profiles" ADD COLUMN "study_track_other" VARCHAR(80);
