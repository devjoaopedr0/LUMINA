import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, LoaderCircle, Wallet, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ApiError, apiLinkPaymentAct, apiLinkPayments, type LinkPaymentRow } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { CYCLE_LABEL, formatDate, formatPrice } from '@/lib/plans';

const GROUPS: { stage: LinkPaymentRow['stage']; title: string; empty?: string }[] = [
  { stage: 'REVIEW', title: 'Para conferir', empty: 'Nenhum pagamento esperando conferência.' },
  { stage: 'REFUND', title: 'Reembolsos pedidos' },
  { stage: 'OPEN', title: 'Escolheram o plano e ainda não avisaram' },
  { stage: 'DONE', title: 'Concluídos' },
];

/** (Admin) Pagamentos pelos links do Mercado Pago: conferir no painel deles e liberar aqui. */
export function LinkPaymentsAdmin() {
  const [rows, setRows] = useState<LinkPaymentRow[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});

  async function load() {
    try {
      setRows(await apiLinkPayments(getAccessToken() ?? ''));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível carregar os pagamentos.');
    }
  }
  useEffect(() => void load(), []);

  async function act(row: LinkPaymentRow, action: 'confirm' | 'reject' | 'refunded', operation?: string) {
    const who = row.name || row.email;
    if (action === 'reject' && !window.confirm(`Avisar ${who} que o pagamento não foi encontrado?`)) return;
    if (action === 'refunded' && !window.confirm(`O valor já foi devolvido no Mercado Pago? O Premium de ${who} acaba agora.`)) return;
    setBusy(row.id);
    setError('');
    try {
      await apiLinkPaymentAct(getAccessToken() ?? '', row.id, action, operation);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível concluir agora.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="min-h-screen bg-surface-card px-4 py-8 text-graphite sm:px-8">
      <div className="mx-auto max-w-4xl">
        <Link to="/app/perfil" className="inline-flex items-center gap-1 text-sm font-semibold"><ArrowLeft size={15} />Meu perfil</Link>
        <h1 className="mt-6 flex items-center gap-2 text-2xl font-bold"><Wallet size={22} />Pagamentos por link</h1>
        <p className="mt-1 text-sm text-graphite-500">
          Procure o pagamento no Mercado Pago, confira o nome, o valor e se foi aprovado, e copie o número da operação para cá. O Premium é liberado na hora.
        </p>
        {error ? <p role="alert" className="mt-4 rounded-xl bg-alert/5 p-3 text-sm text-alert">{error}</p> : null}
        {!rows && !error ? <p role="status" className="mt-6">Carregando…</p> : null}

        {rows ? GROUPS.map(({ stage, title, empty }) => {
          const group = rows.filter((row) => row.stage === stage);
          if (!group.length && !empty) return null;
          return (
            <section key={stage} aria-label={title} className="mt-8">
              <h2 className="text-lg font-semibold">{title}{group.length ? ` (${group.length})` : ''}</h2>
              {group.length ? null : <p className="mt-3 rounded-2xl border border-surface-line bg-white p-6 text-sm">{empty}</p>}
              <ul className="mt-3 space-y-3">
                {group.map((row) => {
                  const operation = typed[row.id] ?? row.operation ?? '';
                  return (
                    <li key={row.id} className="rounded-2xl border border-surface-line bg-white p-4 text-sm">
                      <p className="font-semibold">{row.name || row.email}</p>
                      <p className="break-all text-graphite-500">{row.email}</p>
                      <p className="mt-2 font-semibold">{CYCLE_LABEL[row.cycle]}: {formatPrice(row.priceCents)}</p>
                      <p className="mt-1 text-graphite-500">
                        Escolheu em {formatDate(row.createdAt)}
                        {row.claimedAt ? ` · avisou em ${formatDate(row.claimedAt)}` : ''}
                        {row.payerName ? ` · pago por ${row.payerName}` : ''}
                        {row.operation ? ` · operação ${row.operation}` : ''}
                        {row.accessUntil ? ` · acesso até ${formatDate(row.accessUntil)}` : ''}
                        {row.rejectedAt ? ' · avisado de que não foi encontrado' : ''}
                      </p>
                      {stage === 'REVIEW' || stage === 'OPEN' ? (
                        <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void act(row, 'confirm', operation); }}>
                          <label className="min-w-52 flex-1">
                            Número da operação no Mercado Pago
                            <Input className="mt-2" value={operation} onChange={(e) => setTyped((now) => ({ ...now, [row.id]: e.target.value.replace(/\D/g, '') }))} inputMode="numeric" pattern="\d{6,20}" maxLength={20} title="Só números, de 6 a 20" required />
                          </label>
                          <Button type="submit" disabled={busy !== null}>
                            {busy === row.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Confirmar e liberar
                          </Button>
                          {stage === 'REVIEW' ? <Button type="button" variant="outline" disabled={busy !== null} onClick={() => void act(row, 'reject')}><X className="h-4 w-4" />Não encontrei</Button> : null}
                        </form>
                      ) : null}
                      {stage === 'REFUND' ? (
                        <div className="mt-4">
                          <p>Devolva o valor no Mercado Pago primeiro. Depois, encerre o acesso aqui.</p>
                          <Button type="button" variant="outline" className="mt-3" disabled={busy !== null} onClick={() => void act(row, 'refunded')}>Já devolvi, encerrar acesso</Button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        }) : null}
      </div>
    </main>
  );
}
