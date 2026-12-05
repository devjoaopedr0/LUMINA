-- Metas pessoais do aluno: o progresso é calculado na leitura.
CREATE TABLE "personal_goals" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "metric" VARCHAR(20) NOT NULL,
    "target" INTEGER NOT NULL,
    "period" VARCHAR(10) NOT NULL,
    "start_date" VARCHAR(10),
    "end_date" VARCHAR(10),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "personal_goals_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "personal_goals_user_id_archived_at_idx" ON "personal_goals"("user_id", "archived_at");

ALTER TABLE "personal_goals" ADD CONSTRAINT "personal_goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A API acessa o banco direto; isto fecha a tabela na API pública do Supabase.
ALTER TABLE "personal_goals" ENABLE ROW LEVEL SECURITY;
