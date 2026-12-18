import { useCallback, useEffect, useState } from 'react';
import { Check, EyeOff, Loader2, RotateCcw, Trash2, Undo2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { RichMessage } from '@/components/RichMessage';
import { apiExamBankStatus, apiListContentReports, apiListContributions, apiModerateReport } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { PUBLICATION_LABEL, REPORT_REASON_LABEL, RIGHTS_CONFIRM, SOURCE_KIND_LABEL, type ContentReportView, type ContributionView } from '@/lib/capture';
import { TYPE_LABEL } from '@/lib/question-formats';

import { stemPreview } from "@/lib/question-text";
const token = () => getAccessToken() ?? '';
const errorText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
const date = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
const RIGHTS_LABEL: Record<string, string> = { OFFICIAL_EXAM: 'Prova oficial (direitos a conferir)', AUTHORED_LICENSE: 'Autoral, cedida pelo aluno' };

/**
 * Moderação da Captura Inteligente: questões enviadas por estudantes para o
 * banco compartilhado e denúncias de resoluções e questões.
 */
export function Moderation({ onChanged }: { onChanged: () => void }) {
  const [contributions, setContributions] = useState<ContributionView[] | null>(null);
  const [reports, setReports] = useState<ContentReportView[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    setError('');
    Promise.all([apiListContributions(token()), apiListContentReports(token())])
      .then(([c, r]) => {
        setContributions(c);
        setReports(r);
      })
      .catch((e) => setError(errorText(e, 'Não foi possível carregar a moderação.')));
  }, []);
  useEffect(load, [load]);

  async function decide(c: ContributionView, outcome: 'PUBLISHED' | 'DRAFT' | 'REJECTED') {
    if (!c.bankQuestionId) return;
    let note: string | undefined;
    let rightsChecked = false;
    if (outcome === 'PUBLISHED') {
      rightsChecked = window.confirm(RIGHTS_CONFIRM);
      if (!rightsChecked) return;
      note = window.prompt('Observação para o estudante (opcional):') ?? undefined;
    } else {
      note = window.prompt(outcome === 'DRAFT' ? 'O que o estudante precisa corrigir?' : 'Por que a questão não foi aprovada?') ?? undefined;
      if (!note?.trim()) return;
    }
    setBusy(c.id);
    try {
      await apiExamBankStatus(token(), c.bankQuestionId, outcome, note?.trim() || undefined, rightsChecked);
      load();
      onChanged();
    } catch (e) {
      setError(errorText(e, 'Não foi possível registrar a decisão.'));
    } finally {
      setBusy(null);
    }
  }

  async function moderate(r: ContentReportView, status: 'RESOLVED' | 'DISMISSED', solutionAction?: 'HIDE' | 'REMOVE' | 'RESTORE') {
    const note = window.prompt('Observação da moderação (opcional):') ?? undefined;
    setBusy(r.id);
    try {
      await apiModerateReport(token(), r.id, { status, ...(solutionAction ? { solutionAction } : {}), ...(note?.trim() ? { note: note.trim() } : {}) });
      load();
    } catch (e) {
      setError(errorText(e, 'Não foi possível registrar a moderação.'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {error ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}

      <section>
        <h2 className="text-lg font-bold">Questões enviadas por estudantes</h2>
        <p className="text-sm text-graphite-500">A origem é declarada pelo estudante. Confira o texto com a fonte e os direitos antes de publicar. Para corrigir o texto, abra a questão em “Questões e revisão” (situação Em revisão).</p>
        {contributions === null && !error ? <p className="mt-3 flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />Carregando…</p> : null}
        {contributions && !contributions.length ? <p className="mt-3 text-sm text-graphite-500">Nenhuma questão aguardando revisão.</p> : null}
        <ul className="mt-3 flex flex-col gap-3">
          {contributions?.map((c) => (
            <li key={c.id}>
              <Card className="bg-white">
                <div className="flex flex-wrap items-center gap-2 text-xs text-graphite-500">
                  <span className="rounded-full bg-primary/15 px-2 py-0.5 font-semibold text-primary-700">{PUBLICATION_LABEL[c.status === 'WITHDRAWN' ? 'PRIVATE' : c.status]}</span>
                  <span>{c.author} · {date(c.createdAt)}</span>
                  <span>{SOURCE_KIND_LABEL[c.sourceKind] ?? c.sourceKind}{c.sourceDeclaration?.institution ? ` · ${c.sourceDeclaration.institution}` : ''}{c.sourceDeclaration?.year ? ` ${c.sourceDeclaration.year}` : ''}{c.sourceDeclaration?.originalNumber ? ` · questão ${c.sourceDeclaration.originalNumber}` : ''}</span>
                  {c.rightsBasis ? <span className="font-semibold">{RIGHTS_LABEL[c.rightsBasis] ?? c.rightsBasis}</span> : null}
                  {c.bankQuestion ? <span>{TYPE_LABEL[c.bankQuestion.type]} · {c.bankQuestion.subject}</span> : null}
                  {c.duplicatesJson?.length ? <span className="rounded-full bg-alert/10 px-2 py-0.5 font-semibold text-alert">{c.duplicatesJson.length} parecida(s) no envio</span> : null}
                </div>
                {c.bankQuestion ? <p className="mt-2 text-sm text-graphite-700">{stemPreview(c.bankQuestion.stem, 600)}</p> : null}
                {c.sourceDeclaration?.sourceUrl ? <a href={c.sourceDeclaration.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-xs text-primary-700 underline">Link informado pelo estudante</a> : null}
                {c.sourceDeclaration?.details ? <p className="mt-1 text-xs text-graphite-500">{c.sourceDeclaration.details}</p> : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => void decide(c, 'PUBLISHED')} disabled={busy === c.id}><Check className="h-4 w-4" />Publicar</Button>
                  <Button size="sm" variant="outline" onClick={() => void decide(c, 'DRAFT')} disabled={busy === c.id}><Undo2 className="h-4 w-4" />Pedir correção</Button>
                  <Button size="sm" variant="ghost" onClick={() => void decide(c, 'REJECTED')} disabled={busy === c.id}><X className="h-4 w-4" />Rejeitar</Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="text-lg font-bold">Denúncias abertas</h2>
        <p className="text-sm text-graphite-500">Resoluções com 3 denúncias de pessoas diferentes ficam ocultas até a decisão.</p>
        {reports && !reports.length ? <p className="mt-3 text-sm text-graphite-500">Nenhuma denúncia aberta.</p> : null}
        <ul className="mt-3 flex flex-col gap-3">
          {reports?.map((r) => (
            <li key={r.id}>
              <Card className="bg-white">
                <div className="flex flex-wrap items-center gap-2 text-xs text-graphite-500">
                  <span className="rounded-full bg-alert/10 px-2 py-0.5 font-semibold text-alert">{REPORT_REASON_LABEL[r.reason] ?? r.reason}</span>
                  <span>por {r.reporter} · {date(r.createdAt)}</span>
                  {r.solution ? <span>Resolução de {r.solution.author} · {r.solution.reportCount} denúncia(s) · {r.solution.status === 'HIDDEN' ? 'oculta' : r.solution.status === 'REMOVED' ? 'removida' : 'visível'}</span> : <span>Questão</span>}
                </div>
                {r.details ? <p className="mt-2 text-sm"><span className="font-semibold">Relato:</span> {r.details}</p> : null}
                {r.solution ? (
                  <div className="mt-2 max-h-60 overflow-y-auto rounded-xl bg-surface-card p-3 text-sm"><RichMessage text={r.solution.content} /></div>
                ) : r.question ? (
                  <p className="mt-2 rounded-xl bg-surface-card p-3 text-sm">{r.question.excerpt}</p>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  {r.solution ? (
                    <>
                      <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => void moderate(r, 'RESOLVED', 'HIDE')}><EyeOff className="h-4 w-4" />Ocultar resolução</Button>
                      <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => void moderate(r, 'RESOLVED', 'REMOVE')}><Trash2 className="h-4 w-4" />Remover resolução</Button>
                      {r.solution.status !== 'PUBLISHED' ? <Button size="sm" variant="ghost" disabled={busy === r.id} onClick={() => void moderate(r, 'DISMISSED', 'RESTORE')}><RotateCcw className="h-4 w-4" />Restaurar</Button> : null}
                    </>
                  ) : (
                    <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => void moderate(r, 'RESOLVED')}><Check className="h-4 w-4" />Resolvida</Button>
                  )}
                  <Button size="sm" variant="ghost" disabled={busy === r.id} onClick={() => void moderate(r, 'DISMISSED')}><X className="h-4 w-4" />Descartar denúncia</Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
