import { useRef, useState, type FormEvent } from 'react';
import { CreditCard, Loader2 } from 'lucide-react';
import { CardFields, type CardFieldsHandle } from '@/components/CardFields';
import { Button } from '@/components/ui/Button';
import { ApiError, apiBillingChangeCard, apiBillingPayments, type BillingPayment } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { cardText, formatDate, formatPrice, type SubscriptionView } from '@/lib/plans';

const PAYMENT_LABEL: Record<BillingPayment['status'], string> = { PAID: 'Pago', REFUNDED: 'Devolvido', REFUSED: 'Recusado', PENDING: 'Em andamento' };

/** Cobrança automática no cartão: próxima data, cartão, troca e pagamentos anteriores. */
export function AutopayPanel({ billing, publicKey, onChanged }: { billing: SubscriptionView; publicKey: string | null; onChanged: () => void | Promise<void> }) {
  const autopay = billing.autopay!;
  const fields = useRef<CardFieldsHandle>(null);
  const [changing, setChanging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [payments, setPayments] = useState<BillingPayment[] | null>(null);
  const [loading, setLoading] = useState(false);
  const open = billing.status !== 'CANCELED';
  const card = cardText(autopay.card);
  const facts = [
    ...(open && autopay.chargeCents ? [{ label: 'Valor', value: `${formatPrice(autopay.chargeCents)} por mês` }] : []),
    ...(open && autopay.nextChargeAt ? [{ label: 'Próxima cobrança', value: formatDate(autopay.nextChargeAt) }] : []),
    ...(autopay.totalCharges ? [{ label: 'Cobranças feitas', value: `${autopay.paidCount} de ${autopay.totalCharges}` }] : []),
    ...(card ? [{ label: 'Cartão', value: card }] : []),
  ];

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const payload = await fields.current?.tokenize();
      if (!payload) return;
      await apiBillingChangeCard(getAccessToken() ?? '', payload);
      setChanging(false);
      setNotice('Cartão trocado. As próximas cobranças vão para ele.');
      await onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível trocar o cartão. Tente de novo.');
    } finally {
      setSaving(false);
    }
  }

  async function showPayments() {
    setLoading(true);
    setError('');
    try {
      setPayments(await apiBillingPayments(getAccessToken() ?? ''));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível carregar os pagamentos.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-5 text-sm">
      {open && autopay.refused ? (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">O cartão foi recusado na última cobrança. {publicKey ? 'Cadastre outro cartão para continuar.' : 'Troque o cartão na sua conta do Mercado Pago.'}</p>
      ) : null}
      {facts.length ? (
        <dl className="grid gap-3 sm:grid-cols-2">
          {facts.map((fact) => (
            <div key={fact.label} className="rounded-xl border border-surface-line p-4">
              <dt className="text-xs text-graphite-500">{fact.label}</dt>
              <dd className="mt-1 font-semibold">{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {notice ? <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">{notice}</p> : null}
      {error ? <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error}</p> : null}

      {changing && publicKey ? (
        <form onSubmit={(e) => void save(e)} noValidate aria-label="Trocar cartão" className="mt-5 max-w-lg rounded-xl border border-surface-line p-4">
          <CardFields ref={fields} publicKey={publicKey} />
          <div className="mt-4 flex flex-wrap gap-3">
            <Button type="submit" size="sm" disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Salvar cartão</Button>
            <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => setChanging(false)}>Voltar</Button>
          </div>
        </form>
      ) : (
        <div className="mt-4 flex flex-wrap gap-3">
          {open && publicKey ? <Button type="button" variant={autopay.refused ? 'primary' : 'outline'} size="sm" onClick={() => { setNotice(''); setChanging(true); }}><CreditCard className="h-4 w-4" />Trocar cartão</Button> : null}
          {!payments && (autopay.paidCount > 0 || autopay.refused) ? <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={() => void showPayments()}>{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Ver pagamentos</Button> : null}
        </div>
      )}

      {payments ? (
        payments.length ? (
          <table className="mt-4 w-full max-w-lg text-left">
            <caption className="pb-2 text-left font-semibold">Pagamentos</caption>
            <thead className="sr-only"><tr><th>Data</th><th>Valor</th><th>Situação</th></tr></thead>
            <tbody>
              {payments.map((payment) => (
                <tr key={payment.id} className="border-t border-surface-line">
                  <td className="py-2">{formatDate(payment.date)}</td>
                  <td className="py-2">{formatPrice(payment.amountCents)}</td>
                  <td className="py-2 text-right text-graphite-500">{PAYMENT_LABEL[payment.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="mt-4 text-graphite-500">Nenhum pagamento ainda.</p>
      ) : null}
    </div>
  );
}
