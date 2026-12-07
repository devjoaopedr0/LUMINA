-- Provas marcadas pelo aluno: a data do catálogo é lida ao vivo pela chave.
CREATE TABLE "student_exams" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "date" VARCHAR(10) NOT NULL,
    "catalog_key" VARCHAR(60),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_exams_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "student_exams_user_id_date_idx" ON "student_exams"("user_id", "date");

ALTER TABLE "student_exams" ADD CONSTRAINT "student_exams_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A API acessa o banco direto; isto fecha a tabela na API pública do Supabase.
ALTER TABLE "student_exams" ENABLE ROW LEVEL SECURITY;
