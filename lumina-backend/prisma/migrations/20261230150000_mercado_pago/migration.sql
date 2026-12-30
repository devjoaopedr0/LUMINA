-- Pagamento pelo Mercado Pago, ao lado do Asaas.
-- Só acrescenta: um valor no tipo de origem e duas colunas opcionais.
ALTER TYPE "SubscriptionSource" ADD VALUE IF NOT EXISTS 'MERCADO_PAGO';

ALTER TABLE "subscriptions" ADD COLUMN "provider_preference_id" TEXT;
ALTER TABLE "subscriptions" ADD COLUMN "provider_payment_id" TEXT;

-- Um pagamento libera no máximo uma assinatura.
CREATE UNIQUE INDEX "subscriptions_provider_payment_id_key" ON "subscriptions"("provider_payment_id");
