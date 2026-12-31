import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, Lock } from 'lucide-react';
import { CardCheckout } from '@/components/CardCheckout';
import { Logo } from '@/components/Logo';
import { PixPanel } from '@/components/PixPanel';
import { Button } from '@/components/ui/Button';
import { ApiError, apiBillingMe, type BillingMe } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { CYCLE_LABEL, billingStatusText, canCheckout, formatDate, pixOpen, type BillingCycle } from '@/lib/plans';

/** A API consulta o Mercado Pago no máximo a cada 15 s. */
const CHECK_EVERY_MS = 6000;

/** Tela de pagamento, sem menu: plano, forma de pagamento, resumo e confirmação. */
export function CheckoutPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const cycle: BillingCycle = params.get('plano') === 'mensal' ? 'MONTHLY' : 'YEARLY';
  const [me, setMe] = useState<BillingMe | null>(null);
  const [error, setError] = useState('');
  const [choosing, setChoosing] = useState(false);
  // Pedido que esta tela viu em aberto: quando ele é pago, aparece a confirmação.
  const [orderId, setOrderId] = useState<string | null>(null);
  const running = useRef(false);

  const load = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      const next = await apiBillingMe(getAccessToken() ?? '');
      setMe(next);
      if (next.billing?.status === 'PENDING') setOrderId(next.billing.id);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível abrir o pagamento. Verifique a internet e tente de novo.');
    } finally {
      running.current = false;
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const billing = me?.billing ?? null;
  const pix = !!billing && pixOpen(billing);
  const cardPending = billing?.status === 'PENDING' && !!billing.autopay?.inApp;
  const waiting = pix || cardPending;
  useEffect(() => {
    if (!waiting) return;
    const check = () => { if (!document.hidden) void load(); };
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [waiting, load]);

  const plan = billing ? CYCLE_LABEL[billing.billingCycle].toLowerCase() : '';
  let content;
  if (!me) {
    content = error ? (
      <div className="space-y-4">
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>
        <Button type="button" variant="outline" onClick={() => void load()}>Tentar de novo</Button>
      </div>
    ) : <p role="status" className="flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />Abrindo o pagamento…</p>;
  } else if (billing?.status === 'ACTIVE' && billing.id === orderId) {
    content = (
      <section role="status" className="text-center">
        <CheckCircle2 className="mx-auto h-14 w-14 text-success" />
        <h1 className="mt-4 text-2xl font-bold">{billing.currentPeriodEnd ? 'Pagamento confirmado' : 'Assinatura confirmada'}</h1>
        <p className="mt-2 text-sm text-graphite-500">{billing.currentPeriodEnd ? `Seu Premium ${plan} vale até ${formatDate(billing.currentPeriodEnd)}.` : billingStatusText(billing)}</p>
        <Button type="button" className="mt-6 w-full" onClick={() => navigate('/app')}>Começar a estudar</Button>
        <Link to="/app/plano" className="mt-4 inline-block text-sm text-graphite-500 underline">Ver meu plano</Link>
      </section>
    );
  } else if (cardPending && billing) {
    content = (
      <section>
        <h1 className="text-xl font-bold">{billing.autopay?.refused ? 'Cartão recusado' : 'Cartão cadastrado'}</h1>
        <p role="status" className="mt-3 flex items-start gap-2 text-sm">
          {billing.autopay?.refused ? null : <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />}<span>{billingStatusText(billing)}</span>
        </p>
        <p className="mt-2 text-sm text-graphite-500">{billing.autopay?.refused ? 'Troque o cartão em "Meu plano" para tentar de novo.' : 'Você pode fechar esta tela: avisamos por e-mail quando for aprovado.'}</p>
        <Button type="button" className="mt-6 w-full" onClick={() => navigate('/app/plano')}>{billing.autopay?.refused ? 'Trocar o cartão' : 'Ver meu plano'}</Button>
      </section>
    );
  } else if (pix && billing && !choosing) {
    content = (
      <section>
        <h1 className="text-xl font-bold">Pague com Pix</h1>
        <p className="mt-1 text-sm text-graphite-500">Premium {plan}</p>
        <PixPanel billing={billing} />
        <button type="button" onClick={() => setChoosing(true)} className="mt-5 w-full text-center text-sm font-semibold underline">Escolher outra forma de pagamento</button>
      </section>
    );
  } else if (!me.checkout.card || !canCheckout(me) || !(cycle === 'YEARLY' ? me.checkout.yearly : me.checkout.monthly)) {
    return <Navigate to="/app/plano" replace />;
  } else {
    content = <CardCheckout me={me} cycle={cycle} onBack={() => navigate('/app/plano')} onCreated={async (created) => { setOrderId(created.id); await load(); setChoosing(false); window.scrollTo(0, 0); }} />;
  }

  return (
    <div className="min-h-screen bg-surface text-graphite">
      <header className="border-b border-surface-line bg-white">
        <div className="mx-auto flex max-w-lg items-center justify-between px-5 py-4">
          <Link to="/app" aria-label="Lumina: início"><Logo /></Link>
          <span className="flex items-center gap-1.5 text-xs text-graphite-500"><Lock className="h-3.5 w-3.5" />Pagamento seguro</span>
        </div>
      </header>
      <main className="mx-auto max-w-lg px-5 py-8">{content}</main>
    </div>
  );
}
