import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Check, Clock3, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { AutopayPanel } from '@/components/AutopayPanel';
import { CheckoutForm } from '@/components/CheckoutForm';
import { LinkPaymentPanel } from '@/components/LinkPaymentPanel';
import { PixPanel } from '@/components/PixPanel';
import { StaleOrder } from '@/components/StaleOrder';
import { FormError } from '@/components/signup/FormError';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError, apiAcceptInvite, apiBillingCancel, apiBillingMe, apiPendingInvite, apiSignupAdvance, apiSignupProfile, type BillingMe, type PendingInvite } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { CYCLE_LABEL, PLAN_COMPARISON, chargeText, isStaleOrder, linkInReview, pixOpen, providerLabel } from '@/lib/plans';
import { useSignupProfiles } from '@/lib/use-signup-profiles';
import type { SignupProfile } from '@/lib/signup-flow';

const token = () => getAccessToken() ?? '';
const messageOf = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
/** De quanto em quanto tempo confere o pagamento enquanto a cobrança está aberta. */
const CHECK_EVERY_MS = 8000;

/**
 * Pagamento obrigatório do aluno. Quem libera é o servidor: a etapa só avança
 * quando o Premium está ativo (pagamento confirmado pelo provedor
 * ou licença da escola).
 */
export function PlanStep() {
  const { replaceUser } = useAuth();
  const others = useSignupProfiles().filter((profile) => profile !== 'STUDENT');
  const [me, setMe] = useState<BillingMe | null>(null);
  const [invite, setInvite] = useState<PendingInvite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const check = useCallback(async (manual = false) => {
    if (running.current) return;
    running.current = true;
    if (manual) setChecking(true);
    try {
      const next = await apiBillingMe(token());
      setMe(next);
      setError(null);
      if (next.tier !== 'FREE') replaceUser(await apiSignupAdvance(token(), 'PLAN'));
      else if (manual) setCheckedAt(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
    } catch (e) {
      setError(messageOf(e, 'Não foi possível consultar seu plano. Verifique a internet e tente de novo.'));
    } finally {
      running.current = false;
      setChecking(false);
    }
  }, [replaceUser]);

  useEffect(() => {
    void check();
    // Convite de escola: aceitar pode dispensar o pagamento. Sem resposta, a etapa segue igual.
    void apiPendingInvite(token()).then(setInvite).catch(() => undefined);
  }, [check]);

  const waiting = Boolean(me?.billing && me.billing.status !== 'CANCELED');
  useEffect(() => {
    if (!waiting) return;
    const id = window.setInterval(() => { if (!document.hidden) void check(); }, CHECK_EVERY_MS);
    // Voltou da página de pagamento: confere na hora.
    const onReturn = () => { if (!document.hidden) void check(); };
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [waiting, check]);

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(messageOf(e, fallback));
    } finally {
      setBusy(false);
    }
  }

  const cancelCharge = () => run(async () => {
    await apiBillingCancel(token());
    setChoosing(false);
    await check();
  }, 'Não foi possível cancelar a cobrança.');

  const acceptInvite = () => run(async () => {
    await apiAcceptInvite(token());
    setInvite(null);
    await check();
  }, 'Não foi possível aceitar o convite.');

  const switchTo = (profile: SignupProfile) => run(async () => replaceUser(await apiSignupProfile(token(), profile)), 'Não foi possível trocar o tipo de conta.');

  if (!me) {
    if (!error) return <p role="status" className="flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />Carregando os planos…</p>;
    return (
      <div className="space-y-4">
        <FormError>{error}</FormError>
        <Button type="button" variant="outline" disabled={checking} onClick={() => void check(true)}>Tentar de novo</Button>
      </div>
    );
  }

  const stale = isStaleOrder(me);
  const billing = waiting && !stale ? me.billing : null;
  const confirmed = me.tier !== 'FREE';
  return (
    <div className="space-y-6">
      {invite ? (
        <section aria-label="Convite da instituição" className="rounded-2xl border border-primary/40 bg-primary/10 p-5 text-sm text-graphite">
          <p><strong>{invite.institutionName}</strong> convidou você como <strong>{invite.roleName}</strong>. Se a escola tiver a licença da Lumina, você não precisa pagar.</p>
          <Button type="button" size="sm" className="mt-3" disabled={busy} onClick={() => void acceptInvite()}>Aceitar convite</Button>
        </section>
      ) : null}

      <FormError>{error}</FormError>

      {confirmed ? (
        <p role="status" className="flex items-center gap-2 rounded-2xl border border-success/20 bg-success/5 p-5 text-sm font-semibold text-graphite"><Check className="h-4 w-4 text-success" />Pagamento confirmado.</p>
      ) : billing && !choosing ? (
        <section aria-label="Pagamento pendente" className="rounded-2xl border border-surface-line bg-white p-5">
          <h2 className="flex items-center gap-2 font-semibold text-graphite"><Clock3 className="h-5 w-5 text-primary-700" />{billing.autopay?.refused ? 'Cartão recusado' : 'Aguardando o pagamento'}</h2>
          <p className="mt-2 text-sm text-graphite">
            Premium {CYCLE_LABEL[billing.billingCycle].toLowerCase()}
            {billing.priceCents ? `: ${chargeText(billing)}` : ''}
          </p>
          {billing.autopay?.refused && !billing.invoiceUrl ? <AutopayPanel billing={billing} publicKey={me.checkout.card?.publicKey ?? null} onChanged={() => check()} /> : billing.recurring && billing.source === 'MERCADO_PAGO' && !billing.invoiceUrl ? (
            <p role="status" className="mt-2 text-sm leading-relaxed text-graphite-500">Cartão cadastrado. Esta tela avança sozinha quando o Mercado Pago aprovar a primeira cobrança. Pode fechar e voltar depois.</p>
          ) : pixOpen(billing) ? <PixPanel billing={billing} /> : billing.link ? <LinkPaymentPanel billing={billing} onSent={() => check()} /> : (<>
          <p className="mt-2 text-sm leading-relaxed text-graphite-500">
            Assim que o {providerLabel(billing.source)} confirmar, esta tela avança sozinha. {billing.recurring && billing.source === 'MERCADO_PAGO' ? 'A confirmação pode demorar um pouco' : 'Boleto pode levar alguns dias úteis'}: pode fechar e voltar depois, seu cadastro continua daqui.
          </p>
          {billing.invoiceUrl ? (
            <a href={billing.invoiceUrl} target={billing.source === 'MERCADO_PAGO' ? '_self' : '_blank'} rel="noopener noreferrer" className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-graphite">
              Ir para o pagamento <ExternalLink className="h-4 w-4" />
            </a>
          ) : (
            <p role="status" className="mt-5 flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />Gerando o link do pagamento…</p>
          )}
          </>)}
          {billing.link ? null : <Button type="button" variant="outline" className="mt-3 w-full" disabled={checking} onClick={() => void check(true)}>
            <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />{billing.autopay?.inApp ? 'Conferir agora' : 'Já paguei, conferir agora'}
          </Button>}
          {checkedAt ? <p role="status" className="mt-3 text-center text-xs text-graphite-500">Às {checkedAt}, o pagamento ainda não tinha sido confirmado.</p> : null}
          <div className="mt-5 flex flex-wrap justify-center gap-x-6 gap-y-2 border-t border-surface-line pt-4 text-sm">
            {linkInReview(billing) || (billing.autopay && !billing.invoiceUrl) ? null : <button type="button" disabled={busy} onClick={() => setChoosing(true)} className="font-semibold text-graphite underline">Escolher outro plano</button>}
            <button type="button" disabled={busy} onClick={() => void cancelCharge()} className="font-medium text-graphite-500 underline">Cancelar cobrança</button>
          </div>
        </section>
      ) : (
        <>
          {stale && me.billing?.link ? <StaleOrder billing={me.billing} onSent={() => check()} /> : null}
          <ul className="grid gap-2 rounded-2xl border border-surface-line bg-white p-5 text-sm sm:grid-cols-2">
            {PLAN_COMPARISON.map((row) => (
              <li key={row.key} className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary-700" />
                <span><span className="font-semibold text-graphite">{row.label}:</span> <span className="text-graphite-500">{row.premium.toLowerCase()}</span></span>
              </li>
            ))}
          </ul>
          {me.checkout.available ? (
            <CheckoutForm
              me={me}
              stacked
              onCreated={async () => {
                setCheckedAt(null);
                await check();
                setChoosing(false);
              }}
            />
          ) : (
            <section aria-label="Assinaturas indisponíveis" className="rounded-2xl border border-primary/40 bg-primary/10 p-5 text-sm text-graphite">
              <h2 className="font-semibold">As assinaturas ainda não abriram</h2>
              <p className="mt-2">Sua conta está criada e o cadastro continua daqui quando elas abrirem.</p>
              <Button type="button" variant="outline" size="sm" className="mt-4" disabled={checking} onClick={() => void check(true)}>Conferir de novo</Button>
            </section>
          )}
          {choosing ? <Button type="button" variant="ghost" className="w-full" onClick={() => setChoosing(false)}>Voltar para a cobrança em aberto</Button> : null}
        </>
      )}

      {!billing && !confirmed && others.length ? (
        <p className="border-t border-surface-line pt-5 text-sm text-graphite-500">
          Não é aluno?
          {others.map((profile, index) => (
            <Fragment key={profile}>
              {index ? ' · ' : ' '}
              <button type="button" disabled={busy} onClick={() => void switchTo(profile)} className="font-semibold text-graphite underline">{profile === 'TEACHER' ? 'Sou professor' : 'Sou instituição'}</button>
            </Fragment>
          ))}
        </p>
      ) : null}
    </div>
  );
}
