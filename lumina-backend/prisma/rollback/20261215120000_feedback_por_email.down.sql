-- Desfaz 20261215120000_feedback_por_email: recria a tabela feedbacks vazia (os feedbacks apagados não voltam).
-- Depois, volte o model Feedback no schema.prisma e o código anterior do beta.module.ts.
CREATE TABLE "feedbacks" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" UUID,
    "kind" VARCHAR(10) NOT NULL,
    "message" VARCHAR(2000) NOT NULL,
    "page" VARCHAR(200),
    "status" VARCHAR(10) NOT NULL DEFAULT 'NEW',
    "handled_at" TIMESTAMPTZ(3),
    "handled_by_id" UUID,

    CONSTRAINT "feedbacks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "feedbacks_status_created_at_idx" ON "feedbacks"("status", "created_at");
CREATE INDEX "feedbacks_user_id_created_at_idx" ON "feedbacks"("user_id", "created_at");
ALTER TABLE "feedbacks" ADD CONSTRAINT "feedbacks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "feedbacks" ADD CONSTRAINT "feedbacks_handled_by_id_fkey" FOREIGN KEY ("handled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "feedbacks" ENABLE ROW LEVEL SECURITY;
