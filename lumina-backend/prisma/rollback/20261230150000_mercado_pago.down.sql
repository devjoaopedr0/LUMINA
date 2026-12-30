-- Desfaz 20261230150000_mercado_pago. O valor 'MERCADO_PAGO' do tipo fica: o
-- PostgreSQL não remove valor de enum, e sem uso ele não atrapalha.
DROP INDEX IF EXISTS "subscriptions_provider_payment_id_key";
ALTER TABLE "subscriptions" DROP COLUMN IF EXISTS "provider_payment_id";
ALTER TABLE "subscriptions" DROP COLUMN IF EXISTS "provider_preference_id";
