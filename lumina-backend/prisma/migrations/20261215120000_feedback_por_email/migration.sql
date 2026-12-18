-- O feedback do app passa a ir por e-mail (FEEDBACK_EMAIL_TO) e não fica mais no banco.
-- Aplicar só depois do deploy da API que não usa mais a tabela.
DROP TABLE IF EXISTS "feedbacks";
