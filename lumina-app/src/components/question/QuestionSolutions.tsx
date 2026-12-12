import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Flag, History, ImagePlus, Loader2, MessageSquarePlus, Pencil, PenLine, Sparkles, ThumbsUp, Trash2, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { RichMessage } from '@/components/RichMessage';
import { AssetImage } from '@/components/question/QuestionStem';
import {
  apiAddSolutionImage,
  apiCreateSolution,
  apiDeleteSolution,
  apiListSolutions,
  apiRemoveSolutionImage,
  apiReportSolution,
  apiSolutionAiReview,
  apiSolutionRevisions,
  apiUpdateSolution,
  apiVoteSolution,
  solutionImagePath,
} from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { REPORT_REASON_LABEL, type ReportReason, type Solution } from '@/lib/capture';
import { fileToRaster, rasterToJpeg } from '@/lib/doc-scanner-canvas';

const ExcalidrawCanvas = lazy(() => import('@/components/whiteboard/ExcalidrawCanvas'));
const token = () => getAccessToken() ?? '';
const input = 'w-full rounded-xl border border-surface-line bg-white px-3 py-2 text-sm';
const errorText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
const date = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });

function SolutionEditor({ initial, busy, onSubmit, onCancel }: { initial?: Solution; busy: boolean; onSubmit: (p: { content: string; method?: string; includeWhiteboard?: boolean }) => void; onCancel: () => void }) {
  const [content, setContent] = useState(initial?.content ?? '');
  const [method, setMethod] = useState(initial?.method ?? '');
  const [withBoard, setWithBoard] = useState(Boolean(initial?.whiteboard));
  return (
    <div className="rounded-xl border border-primary/30 bg-white p-3">
      <label className="block text-xs font-semibold text-graphite-600" htmlFor="solution-method">Método (opcional)</label>
      <input id="solution-method" className={input} value={method} onChange={(e) => setMethod(e.target.value)} maxLength={120} placeholder="Ex.: Por conservação de energia" />
      <label className="mt-2 block text-xs font-semibold text-graphite-600" htmlFor="solution-content">Resolução passo a passo. Fórmulas entre $…$</label>
      <textarea id="solution-content" className={`${input} font-mono`} rows={8} value={content} onChange={(e) => setContent(e.target.value)} maxLength={20000} placeholder={'1. O que a questão pede…\n2. Dados…\n3. Cálculo…'} />
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={withBoard} onChange={(e) => setWithBoard(e.target.checked)} />
        Anexar uma cópia do meu quadro desta questão
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" disabled={busy || content.trim().length < 20} onClick={() => onSubmit({ content: content.trim(), method: method.trim() || undefined, includeWhiteboard: withBoard })}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{initial ? 'Salvar edição' : 'Publicar resolução'}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>Cancelar</Button>
        {content.trim().length < 20 ? <span className="self-center text-xs text-graphite-400">Escreva pelo menos 20 caracteres.</span> : null}
      </div>
    </div>
  );
}

function SolutionCard({ questionId, solution, onChanged, onRemoved }: { questionId: string; solution: Solution; onChanged: (s: Solution) => void; onRemoved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [showBoard, setShowBoard] = useState(false);
  const [revisions, setRevisions] = useState<{ id: string; content: string; method: string | null; createdAt: string }[] | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<ReportReason>('INCORRECT');
  const [details, setDetails] = useState('');
  const [review, setReview] = useState<{ comments: string; notice: string } | null>(null);

  async function run<T>(fn: () => Promise<T>, fallback: string): Promise<T | undefined> {
    setBusy(true);
    setMessage('');
    try {
      return await fn();
    } catch (e) {
      setMessage(errorText(e, fallback));
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  async function addImage(file: File | undefined) {
    if (!file) return;
    const created = await run(async () => apiAddSolutionImage(token(), questionId, solution.id, rasterToJpeg(await fileToRaster(file, 1800), 2 * 1024 * 1024)), 'Não foi possível enviar a imagem.');
    if (created) onChanged({ ...solution, images: [...solution.images, created] });
  }

  return (
    <li className="rounded-xl border border-surface-line bg-white p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-graphite-500">
        <span className="rounded-full bg-graphite/5 px-2 py-0.5 font-semibold text-graphite-600"><Users className="mr-1 inline h-3 w-3" />Contribuição de estudante</span>
        <span>{solution.mine ? 'Você' : solution.author} · {date(solution.createdAt)}{solution.editedAt ? ' · editada' : ''}</span>
        {solution.method ? <span className="font-medium text-graphite-700">{solution.method}</span> : null}
        {solution.status === 'HIDDEN' ? <span className="rounded-full bg-alert/10 px-2 py-0.5 font-semibold text-alert">Oculta após denúncias: só você vê, até a moderação revisar</span> : null}
      </div>

      {editing ? (
        <div className="mt-2">
          <SolutionEditor
            initial={solution}
            busy={busy}
            onCancel={() => setEditing(false)}
            onSubmit={async (p) => {
              const updated = await run(() => apiUpdateSolution(token(), questionId, solution.id, p), 'Não foi possível salvar.');
              if (updated) {
                onChanged(updated);
                setEditing(false);
              }
            }}
          />
        </div>
      ) : (
        <div className="mt-2 text-sm"><RichMessage text={solution.content} /></div>
      )}

      {solution.images.length ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {solution.images.map((img) => (
            <span key={img.id} className="relative">
              <AssetImage path={solutionImagePath(questionId, solution.id, img.id)} alt={`Imagem ${img.position} da resolução`} className="max-h-[260px]" />
              {solution.mine ? (
                <button type="button" className="absolute right-1 top-1 rounded-full bg-white/90 p-1" aria-label="Remover imagem" onClick={async () => {
                  const ok = await run(() => apiRemoveSolutionImage(token(), questionId, solution.id, img.id).then(() => true), 'Não foi possível remover.');
                  if (ok !== undefined) onChanged({ ...solution, images: solution.images.filter((i) => i.id !== img.id) });
                }}><X className="h-3 w-3" /></button>
              ) : null}
            </span>
          ))}
        </div>
      ) : null}

      {solution.whiteboard ? (
        <div className="mt-2">
          <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 underline" onClick={() => setShowBoard((v) => !v)}>
            <PenLine className="h-3 w-3" />{showBoard ? 'Esconder quadro' : 'Ver quadro da resolução'}
          </button>
          {showBoard ? (
            <div className="mt-2 h-[50vh] overflow-hidden rounded-xl border border-surface-line">
              <Suspense fallback={<p className="p-3 text-sm text-graphite-500">Abrindo o quadro…</p>}>
                <ExcalidrawCanvas initial={{ elements: solution.whiteboard.elements as Record<string, unknown>[], appState: solution.whiteboard.appState ?? {} }} readOnly onChange={() => undefined} />
              </Suspense>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!solution.mine ? (
          <Button size="sm" variant={solution.votedByMe ? 'secondary' : 'outline'} disabled={busy} onClick={async () => {
            const updated = await run(() => apiVoteSolution(token(), questionId, solution.id, !solution.votedByMe), 'Não foi possível registrar o voto.');
            if (updated) onChanged(updated);
          }} aria-pressed={solution.votedByMe}>
            <ThumbsUp className="h-4 w-4" />Ajudou · {solution.helpfulCount}
          </Button>
        ) : (
          <span className="text-xs text-graphite-500"><ThumbsUp className="mr-1 inline h-3 w-3" />{solution.helpfulCount} acharam útil</span>
        )}
        {solution.revisions ? (
          <Button size="sm" variant="ghost" onClick={async () => {
            if (revisions) return setRevisions(null);
            const rows = await run(() => apiSolutionRevisions(token(), questionId, solution.id), 'Não foi possível abrir o histórico.');
            if (rows) setRevisions(rows);
          }}><History className="h-4 w-4" />Histórico ({solution.revisions})</Button>
        ) : null}
        {solution.mine ? (
          <>
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" />Editar</Button>
            <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full px-4 text-xs font-semibold hover:bg-graphite/5">
              <ImagePlus className="h-4 w-4" />Imagem
              <input type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { void addImage(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            <Button size="sm" variant="ghost" disabled={busy} onClick={async () => {
              const r = await run(() => apiSolutionAiReview(token(), questionId, solution.id), 'A LuminIA não respondeu agora.');
              if (r) setReview(r);
            }}><Sparkles className="h-4 w-4" />Pedir comentários da LuminIA</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={async () => {
              if (!window.confirm('Excluir a sua resolução? Ela some para todos.')) return;
              const ok = await run(() => apiDeleteSolution(token(), questionId, solution.id).then(() => true), 'Não foi possível excluir.');
              if (ok !== undefined) onRemoved();
            }}><Trash2 className="h-4 w-4" />Excluir</Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setReporting((v) => !v)}><Flag className="h-4 w-4" />Denunciar</Button>
        )}
      </div>

      {reporting ? (
        <div className="mt-2 rounded-xl bg-surface-card p-3">
          <select className={input} value={reason} onChange={(e) => setReason(e.target.value as ReportReason)} aria-label="Motivo da denúncia">
            {(Object.keys(REPORT_REASON_LABEL) as ReportReason[]).filter((r) => r !== 'CORRECTION').map((r) => <option key={r} value={r}>{REPORT_REASON_LABEL[r]}</option>)}
          </select>
          <textarea className={`${input} mt-2`} rows={2} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} placeholder="Explique o problema (opcional)" />
          <Button size="sm" className="mt-2" disabled={busy} onClick={async () => {
            const r = await run(() => apiReportSolution(token(), questionId, solution.id, reason, details.trim() || undefined), 'Não foi possível enviar a denúncia.');
            if (r) {
              setReporting(false);
              setMessage(r.hidden ? 'Denúncia registrada. A resolução foi ocultada até a moderação revisar.' : 'Denúncia registrada. A moderação vai revisar.');
            }
          }}>Enviar denúncia</Button>
        </div>
      ) : null}

      {review ? (
        <div className="mt-2 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">
          <p className="mb-1 text-xs font-semibold text-graphite-600">{review.notice}</p>
          <RichMessage text={review.comments} />
        </div>
      ) : null}

      {revisions ? (
        <ol className="mt-2 flex flex-col gap-2 text-xs">
          {revisions.map((r) => (
            <li key={r.id} className="rounded-lg bg-surface-card p-2">
              <p className="font-semibold text-graphite-600">Versão de {date(r.createdAt)}{r.method ? ` · ${r.method}` : ''}</p>
              <p className="mt-1 whitespace-pre-line text-graphite-600">{r.content}</p>
            </li>
          ))}
        </ol>
      ) : null}

      {message ? <p role="status" className="mt-2 text-xs text-graphite-600">{message}</p> : null}
    </li>
  );
}

/**
 * Resoluções colaborativas: várias por questão, de estudantes, com votos,
 * denúncias e histórico. Ninguém certifica que estão corretas.
 */
export function QuestionSolutions({ questionId, startOpen = false }: { questionId: string; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [data, setData] = useState<{ disclaimer: string; solutions: Solution[] } | null>(null);
  const [error, setError] = useState('');
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError('');
    apiListSolutions(token(), questionId)
      .then(setData)
      .catch((e) => setError(errorText(e, 'Não foi possível carregar as resoluções.')));
  }, [questionId]);

  useEffect(() => {
    if (open && !data) load();
  }, [open, data, load]);

  const replace = (s: Solution) => setData((d) => (d ? { ...d, solutions: d.solutions.map((x) => (x.id === s.id ? s : x)) } : d));

  if (!open) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        <Users className="h-4 w-4" />Resoluções de estudantes
      </Button>
    );
  }

  const mine = data?.solutions.some((s) => s.mine);
  return (
    <section className="mt-4 rounded-2xl border border-surface-line bg-surface-card/60 p-4" aria-label="Resoluções de estudantes">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold"><Users className="h-4 w-4" />Resoluções de estudantes{data ? ` (${data.solutions.length})` : ''}</h3>
        <div className="flex gap-2">
          {!writing ? <Button size="sm" variant="outline" onClick={() => setWriting(true)}><MessageSquarePlus className="h-4 w-4" />{mine ? 'Outra resolução' : 'Escrever resolução'}</Button> : null}
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)} aria-label="Fechar resoluções"><X className="h-4 w-4" /></Button>
        </div>
      </div>
      {data ? <p className="mt-1 text-xs text-graphite-500">{data.disclaimer}</p> : null}
      {error ? <p role="alert" className="mt-2 text-sm text-red-700">{error}</p> : null}
      {writing ? (
        <div className="mt-3">
          <SolutionEditor
            busy={busy}
            onCancel={() => setWriting(false)}
            onSubmit={async (p) => {
              setBusy(true);
              try {
                const created = await apiCreateSolution(token(), questionId, p);
                setData((d) => (d ? { ...d, solutions: [...d.solutions, created] } : d));
                setWriting(false);
              } catch (e) {
                setError(errorText(e, 'Não foi possível publicar.'));
              } finally {
                setBusy(false);
              }
            }}
          />
        </div>
      ) : null}
      {!data && !error ? <p className="mt-3 flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />Carregando…</p> : null}
      {data && !data.solutions.length && !writing ? <p className="mt-3 text-sm text-graphite-500">Ainda ninguém resolveu. Que tal ser o primeiro?</p> : null}
      {data?.solutions.length ? (
        <ul className="mt-3 flex flex-col gap-3">
          {data.solutions.map((s) => (
            <SolutionCard key={s.id} questionId={questionId} solution={s} onChanged={replace} onRemoved={() => setData((d) => (d ? { ...d, solutions: d.solutions.filter((x) => x.id !== s.id) } : d))} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
