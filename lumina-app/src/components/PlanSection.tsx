import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, Crown, ExternalLink, Gift, Loader2 } from 'lucide-react';
import { AutopayPanel } from '@/components/AutopayPanel';
import { CheckoutForm } from '@/components/CheckoutForm';
import { LinkPaymentPanel } from '@/components/LinkPaymentPanel';
import { PixPanel } from '@/components/PixPanel';
import { StaleOrder } from '@/components/StaleOrder';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { LEGAL_ENTITY } from '@/content/legal';
import { ApiError, apiBillingCancel, apiBillingMe, type BillingMe } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import {
  CYCLE_LABEL,
  FEATURE_LABEL,
  PLAN_COMPARISON,
  billingStatusText,
  canCheckout,
  chargeText,
  formatDate,
  isStaleOrder,
  pixOpen,
  planOriginText,
  providerLabel,
  usageRatio,
  usageText,
  type SubscriptionView,
} from '@/lib/plans';

const token = () => getAccessToken() ?? '';

/** O plano dentro de "Perfil e plano". O endereço /app/plano leva a esta seção. */
export function PlanSection() {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const sectionRef = useRef<HTMLElement>(null);
  const [me, setMe] = useState<BillingMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [canceling, setCanceling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      setMe(await apiBillingMe(token()));
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível carregar seu plano.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Quem chega por /app/plano desce até aqui; repete quando o conteúdo termina de carregar.
  useEffect(() => {
    if (hash === '#plano') sectionRef.current?.scrollIntoView({ block: 'start' });
  }, [hash, loading]);

  // A primeira cobrança pode levar alguns segundos para ser gerada no Asaas.
  useEffect(() => {
    if (me?.billing?.status !== 'PENDING' || me.billing.invoiceUrl) return;
    const timer = window.setTimeout(() => void load(), 5000);
    return () => window.clearTimeout(timer);
  }, [me, load]);

  // Mercado Pago: o aluno volta para cá e a confirmação pode levar alguns segundos.
  const awaiting = me?.billing?.status === 'PENDING' && me.billing.source === 'MERCADO_PAGO';
  useEffect(() => {
    if (!awaiting) return;
    const check = () => { if (!document.hidden) void load(); };
    const timer = window.setInterval(check, 15_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [awaiting, load]);

  async function openInvoice(subscription: SubscriptionView) {
    await load();
    if (subscription.invoiceUrl && !subscription.link) window.open(subscription.invoiceUrl, '_blank', 'noopener,noreferrer');
  }

  async function cancel(refund = false) {
    setCanceling(true);
    setError('');
    try {
      const result = await apiBillingCancel(token(), refund);
      setConfirmCancel(false);
      await load();
      if (result.refundRequested) setNotice('Pedido de reembolso recebido. A equipe da Lumina vai devolver o valor pelo Mercado Pago.');
      if (result.renewalOff) setNotice('Renovação desligada. As cobranças deste ano continuam até a última e o plano não renova.');
      if (result.refunded) setNotice('Plano cancelado e reembolso pedido. No cartão, o estorno pode levar até 10 dias úteis.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível cancelar.');
    } finally {
      setCanceling(false);
    }
  }

  const stale = !!me && isStaleOrder(me);
  const billing = stale ? null : me?.billing ?? null;
  const offer = me?.checkout ?? null;
  const autopay = billing?.autopay ?? null;
  const canSubscribe = !!me && canCheckout(me);
  const mercadoPago = billing?.source === 'MERCADO_PAGO';
  const ended = mercadoPago && !!billing?.currentPeriodEnd && new Date(billing.currentPeriodEnd) <= new Date();
  const byLink = !!billing?.link;
  const recurring = mercadoPago && !!billing?.recurring;
  // A assinatura pode ser cancelada mesmo depois do fim do período: a cobrança ainda pode voltar.
  // Anual no cartão já em cobrança: cancelar só desliga a renovação.
  const yearlyInProgress = !!autopay?.totalCharges && autopay.paidCount > 0;
  const refundable = autopay?.refundUntil ?? null;
  const paying = billing && !(yearlyInProgress && autopay?.renewalOff && !refundable) && !billing.link?.refundRequestedAt && billing.status !== 'CANCELED' && (!ended || recurring);

  return (
    <section id="plano" ref={sectionRef} aria-labelledby="plano-titulo" className="mt-10 scroll-mt-6 border-t border-surface-line pt-10">
        <header className="mb-6">
          <h2 id="plano-titulo" className="text-2xl font-semibold text-graphite">Meu plano</h2>
          <p className="mt-2 max-w-3xl text-sm text-graphite-500">
            Veja o que está incluído no seu plano, quanto você já usou e, se quiser, assine o Premium.{' '}
            {me?.checkout.card ? 'Os dados do cartão vão direto para o Mercado Pago: a Lumina não recebe o número nem o código.' : `O pagamento acontece na página segura do ${providerLabel(me?.checkout.provider)}: a Lumina não recebe dados do seu cartão.`}
          </p>
        </header>

        {error ? (
          <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">
            {notice}
          </p>
        ) : null}

        {loading ? (
          <p role="status" className="rounded-xl bg-white p-6 text-sm text-graphite-500">
            Carregando seu plano…
          </p>
        ) : null}

        {me ? (
          <div className="space-y-6">
            <Card className="bg-white p-6 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-graphite-400">Plano atual</p>
                  <h3 className="mt-2 flex items-center gap-2 text-2xl font-bold">
                    {me.tier !== 'FREE' ? <Crown className="h-6 w-6 text-primary-700" /> : null}
                    {me.tierLabel}
                  </h3>
                  <p className="mt-2 text-sm text-graphite-500">{planOriginText(me)}</p>
                </div>
                {me.source === 'FOUNDER' ? (
                  <span className="inline-flex items-center gap-2 rounded-full bg-primary/15 px-3 py-1.5 text-xs font-semibold text-primary-700">
                    <Gift className="h-4 w-4" />Fundador
                  </span>
                ) : null}
              </div>

              <ul className="mt-6 grid gap-4 sm:grid-cols-2">
                {me.usage.map((usage) => (
                  <li key={usage.feature} className="rounded-xl border border-surface-line p-4">
                    <p className="text-sm font-semibold">{FEATURE_LABEL[usage.feature]}</p>
                    <p className="mt-1 text-xs text-graphite-500">{usageText(usage)}</p>
                    {usage.limit ? (
                      <div
                        className="mt-3 h-2 overflow-hidden rounded-full bg-surface-line"
                        role="progressbar"
                        aria-label={FEATURE_LABEL[usage.feature]}
                        aria-valuemin={0}
                        aria-valuemax={usage.limit}
                        aria-valuenow={usage.used}
                      >
                        <div
                          className={`h-full rounded-full ${usageRatio(usage) >= 1 ? 'bg-red-500' : 'bg-primary'}`}
                          style={{ width: `${Math.round(usageRatio(usage) * 100)}%` }}
                        />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Card>

            {stale && me.billing?.link ? <StaleOrder billing={me.billing} onSent={load} /> : null}

            {billing ? (
              <Card className="bg-white p-6 sm:p-8">
                <h3 className="text-xl font-bold">Assinatura Premium</h3>
                <p className="mt-2 text-sm text-graphite-500">{billingStatusText(billing)}</p>
                {billing.priceCents ? (
                  <p className="mt-1 text-sm text-graphite-500">
                    {billing.billingCycle === 'YEARLY' || mercadoPago ? `${CYCLE_LABEL[billing.billingCycle]}: ` : ''}{chargeText(billing)}.
                  </p>
                ) : null}
                {me.renewal?.canRenew ? (
                  <p className="mt-3 rounded-xl bg-primary/10 p-3 text-sm">
                    Seu Premium {ended ? 'terminou' : 'termina'} em {formatDate(me.renewal.endsAt)}. Renove abaixo para {ended ? 'voltar a usar' : 'não perder o acesso'}.
                  </p>
                ) : null}
                {autopay && !billing.invoiceUrl ? <AutopayPanel billing={billing} publicKey={me.checkout.card?.publicKey ?? null} onChanged={load} /> : null}
                {byLink && billing.status === 'PENDING' ? <div className="max-w-xl"><LinkPaymentPanel billing={billing} onSent={load} /></div> : null}
                {pixOpen(billing) ? <div className="max-w-lg"><PixPanel billing={billing} /></div> : null}
                <div className="mt-5 flex flex-wrap gap-3">
                  {!byLink && billing.invoiceUrl && billing.status !== 'CANCELED' ? (
                    <a
                      href={billing.invoiceUrl}
                      target={mercadoPago ? '_self' : '_blank'}
                      rel="noopener noreferrer"
                      className="inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-graphite"
                    >
                      {recurring ? 'Cadastrar o cartão' : 'Pagar cobrança'} <ExternalLink className="h-4 w-4" />
                    </a>
                  ) : null}
                  {paying && !confirmCancel ? (
                    <Button variant="outline" onClick={() => setConfirmCancel(true)}>
                      {yearlyInProgress && !refundable ? 'Desligar a renovação' : 'Cancelar assinatura'}
                    </Button>
                  ) : null}
                </div>
                {confirmCancel ? (
                  <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
                    <p>
                      {yearlyInProgress
                        ? `O plano anual tem ${autopay?.totalCharges} cobranças, e ${autopay?.paidCount === 1 ? '1 já foi feita' : `${autopay?.paidCount} já foram feitas`}. ${autopay?.renewalOff ? 'A renovação já está desligada.' : 'Ao desligar a renovação, as que faltam continuam e o plano termina depois da última.'}${refundable ? ` Até ${formatDate(refundable)}, você também pode desistir: devolvemos o valor inteiro, não há novas cobranças e o Premium acaba na hora.` : ''}`
                        : recurring && refundable
                        ? `Você pode encerrar a assinatura e usar o que já pagou até ${formatDate(billing.currentPeriodEnd)}. Até ${formatDate(refundable)}, também pode receber o valor inteiro de volta; nesse caso o Premium acaba na hora.`
                        : recurring
                        ? `A assinatura será encerrada e não haverá novas cobranças.${billing.currentPeriodEnd && !ended ? ` O que já foi pago continua valendo até ${formatDate(billing.currentPeriodEnd)}.` : ''}${billing.status === 'PENDING' ? '' : ` Para pedir reembolso nos 7 primeiros dias, escreva para ${LEGAL_ENTITY.contactEmail}.`}`
                        : mercadoPago
                        ? billing.status === 'PENDING'
                          ? byLink ? 'O pedido será cancelado. Se você já pagou, avise antes de cancelar.' : billing.pix ? 'O código Pix deixa de valer. Se você já pagou, espere a confirmação.' : 'O link de pagamento será encerrado. Se você já pagou, espere a confirmação.'
                          : byLink ? 'Nos 7 primeiros dias você pode pedir o reembolso integral. A equipe devolve o valor pelo Mercado Pago, e então o Premium acaba.'
                          : 'Nos 7 primeiros dias o valor é devolvido por inteiro e o Premium acaba na hora. Depois disso não há o que cancelar: o plano não renova sozinho.'
                        : billing.billingCycle === 'YEARLY'
                        ? billing.status === 'PENDING'
                          ? 'A cobrança do plano anual ainda não paga será removida.'
                          : 'Nos 7 primeiros dias o plano anual é estornado por inteiro e o Premium acaba na hora. Depois disso não há cobrança a cancelar: o anual não renova sozinho.'
                        : `A recorrência será encerrada e cobranças em aberto serão removidas.${billing.currentPeriodEnd ? ` O que já foi pago continua valendo até ${formatDate(billing.currentPeriodEnd)}.` : ''}`}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-3">
                      {yearlyInProgress && autopay?.renewalOff ? null : <Button variant="secondary" size="sm" onClick={() => void cancel()} disabled={canceling}>
                        {canceling ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{yearlyInProgress ? 'Desligar a renovação' : 'Confirmar cancelamento'}
                      </Button>}
                      {refundable ? <Button variant="outline" size="sm" onClick={() => void cancel(true)} disabled={canceling}>Desistir e receber o dinheiro de volta</Button> : null}
                      <Button variant="ghost" size="sm" onClick={() => setConfirmCancel(false)} disabled={canceling}>
                        Manter assinatura
                      </Button>
                    </div>
                  </div>
                ) : null}
              </Card>
            ) : null}

            <Card className="bg-white p-6 sm:p-8">
              <h3 className="text-xl font-bold">Gratuito × Premium</h3>
              <div className="mt-5 overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-surface-line text-xs uppercase tracking-wider text-graphite-400">
                      <th className="py-3 pr-4 font-semibold">Recurso</th>
                      <th className="py-3 pr-4 font-semibold">Gratuito</th>
                      <th className="py-3 font-semibold">Premium</th>
                    </tr>
                  </thead>
                  <tbody>
                    {PLAN_COMPARISON.map((row) => (
                      <tr key={row.key} className="border-b border-surface-line last:border-0">
                        <td className="py-3 pr-4 font-medium">{row.label}</td>
                        <td className="py-3 pr-4 text-graphite-500">{row.free}</td>
                        <td className="py-3 font-semibold">{row.premium}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {me.founderCampaign.open && me.tier === 'FREE' ? (
                <p className="mt-5 flex items-start gap-2 rounded-xl bg-primary/10 p-4 text-sm">
                  <Gift className="mt-0.5 h-4 w-4 shrink-0 text-primary-700" />
                  Campanha de fundadores: os primeiros alunos independentes ganham {me.founderCampaign.grantMonths} meses de Premium sem cobrança
                  ({me.founderCampaign.remaining} vagas restantes, até {formatDate(me.founderCampaign.endsAt)}).
                </p>
              ) : null}

              {canSubscribe && offer ? (
                <div className="mt-6">
                  <CheckoutForm me={me} onCreated={openInvoice} onContinue={(cycle) => navigate(`/app/assinar?plano=${cycle === 'YEARLY' ? 'anual' : 'mensal'}`)} />
                </div>
              ) : null}

              {me.isStudent && !me.checkout.available && me.tier === 'FREE' ? (
                <p className="mt-6 flex items-center gap-2 text-sm text-graphite-500">
                  <Check className="h-4 w-4" />A assinatura Premium abre em breve.
                </p>
              ) : null}
            </Card>
          </div>
        ) : null}
    </section>
  );
}
