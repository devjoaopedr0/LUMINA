import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BookMarked, Camera, Crop, Loader2, Pencil, PenLine, Search, Send, Trash2, Undo2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CaptureQuestionForm } from '@/components/capture/CaptureQuestionForm';
import { DuplicatesList } from '@/components/capture/DuplicatesList';
import { FigureCropper } from '@/components/capture/FigureCropper';
import { SourceForm } from '@/components/capture/SourceForm';
import { QuestionResolution } from '@/components/QuestionResolution';
import { QuestionProvenance } from '@/components/question/QuestionProvenance';
import { QuestionSolutions } from '@/components/question/QuestionSolutions';
import { AlternativeText, QuestionStem } from '@/components/question/QuestionStem';
import { WhiteboardPanel } from '@/components/whiteboard/WhiteboardPanel';
import {
  apiAddPrivateFigure,
  apiDeletePrivateQuestion,
  apiGetPrivateQuestion,
  apiListPrivateQuestions,
  apiPrivateDuplicates,
  apiRemovePrivateFigure,
  apiRequestPublication,
  apiUpdatePrivateQuestion,
  apiWithdrawPublication,
  ApiError,
} from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import {
  capturePayload,
  formFromQuestion,
  formProblems,
  publicationBlock,
  PUBLICATION_LABEL,
  type CaptureForm,
  type DuplicateView,
  type PrivateQuestionDetail,
  type PrivateQuestionSummary,
  type PublicationStatus,
  type SourceDeclaration,
} from '@/lib/capture';
import { TYPE_LABEL } from '@/lib/question-formats';

const token = () => getAccessToken() ?? '';
const errorText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

const STATUS_CLASS: Record<PublicationStatus, string> = {
  PRIVATE: 'bg-graphite/5 text-graphite-600',
  PENDING_REVIEW: 'bg-primary/15 text-primary-700',
  APPROVED: 'bg-success/10 text-success',
  REJECTED: 'bg-red-50 text-red-700',
  NEEDS_CORRECTION: 'bg-alert/10 text-alert',
};

function StatusBadge({ status }: { status: PublicationStatus }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_CLASS[status]}`}>{PUBLICATION_LABEL[status]}</span>;
}

function Shell({ back, children }: { back: { to: string; label: string }; children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-surface-card px-4 py-8 text-graphite sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link to={back.to} className="inline-flex items-center gap-2 text-sm font-semibold"><ArrowLeft size={16} />{back.label}</Link>
        {children}
      </div>
    </main>
  );
}

function PrivateList() {
  const [items, setItems] = useState<PrivateQuestionSummary[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');

  useEffect(() => {
    apiListPrivateQuestions(token())
      .then(setItems)
      .catch((e) => setError(errorText(e, 'Não foi possível carregar o acervo.')));
  }, []);

  const q = filter.trim().toLowerCase();
  const shown = (items ?? []).filter((i) => !q || `${i.excerpt} ${i.subject} ${i.topic} ${i.source ?? ''}`.toLowerCase().includes(q));
  return (
    <Shell back={{ to: '/app/capturar-questao', label: 'Capturar questão' }}>
      <header className="my-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-primary-700"><BookMarked size={20} />Acervo particular</p>
          <h1 className="mt-2 text-3xl font-bold">Minhas questões</h1>
          <p className="mt-2 text-graphite-500">Questões que você capturou. Só você vê, a menos que envie uma para o banco compartilhado.</p>
        </div>
        <Link to="/app/capturar-questao" className="inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-graphite"><Camera className="h-4 w-4" />Capturar questão</Link>
      </header>
      {error ? <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p> : null}
      {items === null && !error ? <p className="flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />Carregando…</p> : null}
      {items?.length ? (
        <label className="mb-3 flex items-center gap-2 rounded-xl border border-surface-line bg-white px-3">
          <Search className="h-4 w-4 text-graphite-400" />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} className="h-11 w-full bg-transparent text-sm outline-none" placeholder="Buscar por texto, disciplina ou origem" aria-label="Buscar no acervo" />
        </label>
      ) : null}
      {items && !items.length ? <Card className="bg-white"><p className="text-sm text-graphite-600">Você ainda não capturou nenhuma questão.</p></Card> : null}
      <ul className="flex flex-col gap-3">
        {shown.map((i) => (
          <li key={i.id}>
            <Link to={`/app/capturar-questao/acervo/${i.id}`} className="block rounded-2xl border border-surface-line bg-white p-4 hover:border-graphite/30">
              <div className="flex flex-wrap items-center gap-2 text-xs text-graphite-500">
                <StatusBadge status={i.publicationStatus} />
                <span className="font-semibold text-graphite-700">{i.subject}</span>
                {i.topic ? <span>{i.topic}</span> : null}
                <span>{TYPE_LABEL[i.type]}</span>
                {!i.answerable ? <span className="rounded-full bg-graphite/5 px-2 py-0.5">sem gabarito</span> : null}
                {i.solutions ? <span>{i.solutions} {i.solutions === 1 ? 'resolução' : 'resoluções'}</span> : null}
              </div>
              <p className="mt-2 text-sm text-graphite-700">{i.excerpt}</p>
              {i.source ? <p className="mt-1 text-xs text-graphite-400">{i.source}</p> : null}
            </Link>
          </li>
        ))}
      </ul>
    </Shell>
  );
}

function PublicationPanel({ detail, onChange }: { detail: PrivateQuestionDetail; onChange: (d: PrivateQuestionDetail) => void }) {
  const [duplicates, setDuplicates] = useState<DuplicateView[] | null>(null);
  const [needsAck, setNeedsAck] = useState(false);
  const [ack, setAck] = useState(false);
  const [exact, setExact] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pub = detail.publication;
  const block = pub.canRequest ? null : (pub.blockedReason ?? publicationBlock(detail.source));

  async function check() {
    setBusy(true);
    setError('');
    try {
      setDuplicates(await apiPrivateDuplicates(token(), detail.question.id));
    } catch (e) {
      setError(errorText(e, 'Não foi possível procurar questões parecidas.'));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    setBusy(true);
    setError('');
    try {
      onChange(await apiRequestPublication(token(), detail.question.id, { acknowledgeDuplicates: ack }));
      setNeedsAck(false);
    } catch (e) {
      const data = e instanceof ApiError ? (e.data as { code?: string; duplicates?: DuplicateView[] } | null) : null;
      if (data?.duplicates) setDuplicates(data.duplicates);
      if (data?.code === 'POSSIBLE_DUPLICATES') setNeedsAck(true);
      if (data?.code === 'DUPLICATE') setExact(true);
      setError(errorText(e, 'Não foi possível enviar.'));
    } finally {
      setBusy(false);
    }
  }

  async function withdraw() {
    setBusy(true);
    setError('');
    try {
      onChange(await apiWithdrawPublication(token(), detail.question.id));
    } catch (e) {
      setError(errorText(e, 'Não foi possível cancelar o envio.'));
    } finally {
      setBusy(false);
    }
  }

  const canSend = !block && (pub.status === 'PRIVATE' || pub.status === 'NEEDS_CORRECTION' || pub.status === 'REJECTED') && !exact;
  return (
    <Card id="compartilhar" className="bg-white">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-bold">Banco compartilhado</h2>
        <StatusBadge status={pub.status} />
      </div>
      <p className="mt-1 text-xs text-graphite-500">Enviar não publica na hora: a equipe da LUMINA revisa o conteúdo, a origem e os direitos antes. A origem continua marcada como declarada por você.</p>
      {pub.note ? <p className="mt-2 rounded-xl bg-surface-card p-3 text-sm"><span className="font-semibold">Nota da revisão:</span> {pub.note}</p> : null}
      {pub.status === 'APPROVED' && pub.bankQuestionId ? <Link to={`/app/questoes?questionId=${pub.bankQuestionId}`} className="mt-2 inline-block text-sm font-semibold text-primary-700 underline">Ver no banco de questões</Link> : null}
      {block && pub.status !== 'APPROVED' && pub.status !== 'PENDING_REVIEW' ? <p className="mt-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{block}</p> : null}
      {error ? <p role="alert" className="mt-2 text-sm text-red-700">{error}</p> : null}
      {duplicates ? <div className="mt-3"><DuplicatesList items={duplicates} /></div> : null}
      {needsAck && !exact ? (
        <label className="mt-3 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={ack} onChange={(e) => setAck(e.target.checked)} />
          Conferi as questões parecidas e a minha é diferente.
        </label>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {pub.status !== 'APPROVED' ? <Button size="sm" variant="outline" onClick={() => void check()} disabled={busy}><Search className="h-4 w-4" />Procurar parecidas</Button> : null}
        {canSend ? (
          <Button size="sm" onClick={() => void send()} disabled={busy || (needsAck && !ack)}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{pub.status === 'NEEDS_CORRECTION' ? 'Reenviar corrigida' : 'Enviar para revisão'}
          </Button>
        ) : null}
        {pub.status === 'PENDING_REVIEW' ? <Button size="sm" variant="ghost" onClick={() => void withdraw()} disabled={busy}><Undo2 className="h-4 w-4" />Cancelar envio</Button> : null}
      </div>
    </Card>
  );
}

function PrivateDetail({ id }: { id: string }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [detail, setDetail] = useState<PrivateQuestionDetail | null>(null);
  const [error, setError] = useState('');
  const [board, setBoard] = useState(params.get('quadro') === '1');
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<CaptureForm | null>(null);
  const [source, setSource] = useState<SourceDeclaration | null>(null);
  const [cropping, setCropping] = useState(false);
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    apiGetPrivateQuestion(token(), id)
      .then(setDetail)
      .catch((e) => setError(errorText(e, 'Não foi possível abrir a questão.')));
  }, [id]);
  useEffect(() => load(), [load]);

  useEffect(() => {
    if (detail && window.location.hash === '#compartilhar') document.getElementById('compartilhar')?.scrollIntoView({ behavior: 'smooth' });
  }, [detail]);

  function startEdit() {
    if (!detail) return;
    setForm(formFromQuestion(detail.question));
    setSource(detail.source);
    setEditing(true);
  }

  async function act<T>(label: string, fn: () => Promise<T>, fallback: string) {
    setBusy(label);
    setError('');
    try {
      return await fn();
    } catch (e) {
      setError(errorText(e, fallback));
      return undefined;
    } finally {
      setBusy('');
    }
  }

  async function saveEdit() {
    if (!form) return;
    const updated = await act('Salvando…', () => apiUpdatePrivateQuestion(token(), id, { question: capturePayload(form), ...(source ? { source } : {}) }), 'Não foi possível salvar.');
    if (updated) {
      setDetail(updated);
      setEditing(false);
    }
  }

  async function addFigure(dataUrl: string, alt: string) {
    const asset = await apiAddPrivateFigure(token(), id, dataUrl, alt || undefined);
    setForm((f) => (f ? { ...f, stem: `${f.stem.trimEnd()}\n\n![${alt || `Figura ${asset.position}`}](asset:${asset.id})\n` } : f));
    const fresh = await apiGetPrivateQuestion(token(), id);
    setDetail(fresh);
  }

  async function removeFigure(assetId: string) {
    const ok = await act('Removendo…', () => apiRemovePrivateFigure(token(), id, assetId).then(() => true), 'Não foi possível remover a figura.');
    if (ok === undefined) return;
    setForm((f) => (f ? { ...f, stem: f.stem.replace(new RegExp(`!\\[[^\\]]*\\]\\(asset:${assetId}\\)\\n?`, 'g'), '') } : f));
    load();
  }

  async function remove() {
    if (!window.confirm('Excluir esta questão do seu acervo? As fotos, o quadro e as resoluções dela também serão apagados. Se ela estiver em análise, o envio é cancelado.')) return;
    const ok = await act('Excluindo…', () => apiDeletePrivateQuestion(token(), id).then(() => true), 'Não foi possível excluir.');
    if (ok !== undefined) navigate('/app/capturar-questao/acervo', { replace: true });
  }

  if (!detail) {
    return (
      <Shell back={{ to: '/app/capturar-questao/acervo', label: 'Minhas questões' }}>
        <div className="mt-6">{error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p> : <p className="flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />Abrindo…</p>}</div>
      </Shell>
    );
  }

  const q = detail.question;
  const locked = detail.publication.status === 'PENDING_REVIEW';
  const problems = form ? formProblems(form) : { blocking: [], notes: [] };
  const figures = detail.images.filter((i) => i.kind === 'FIGURE');
  const pages = detail.images.filter((i) => i.kind === 'ORIGINAL_PAGE').map((p, i) => ({ path: `/questions/${q.id}/assets/${p.id}`, label: `Página ${i + 1}` }));

  return (
    <Shell back={{ to: '/app/capturar-questao/acervo', label: 'Minhas questões' }}>
      <header className="my-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold">{q.subject || 'Questão'}{q.topic ? ` · ${q.topic}` : ''}</h1>
          <StatusBadge status={detail.publication.status} />
        </div>
        {!editing ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={startEdit} disabled={locked} title={locked ? 'Cancele o envio para editar' : undefined}><Pencil className="h-4 w-4" />Editar</Button>
            <Button size="sm" variant="ghost" onClick={() => void remove()}><Trash2 className="h-4 w-4" />Excluir</Button>
          </div>
        ) : null}
      </header>
      {error ? <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p> : null}
      {busy ? <p role="status" className="mb-4 flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />{busy}</p> : null}

      {editing && form ? (
        <div className="flex flex-col gap-4">
          <Card className="bg-white">
            <CaptureQuestionForm
              value={form}
              onChange={setForm}
              questionId={q.id}
              assets={q.assets}
              figureTools={
                cropping ? (
                  <FigureCropper pages={pages} onFigure={addFigure} onClose={() => setCropping(false)} />
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => setCropping(true)}><Crop className="h-4 w-4" />Adicionar figura</Button>
                    {figures.map((f) => (
                      <span key={f.id} className="inline-flex items-center gap-1 rounded-full bg-graphite/5 px-2 py-1 text-xs">
                        {f.alt || `Figura ${f.position}`}
                        <button type="button" onClick={() => void removeFigure(f.id)} aria-label="Remover figura" className="text-graphite-400 hover:text-alert"><X className="h-3 w-3" /></button>
                      </span>
                    ))}
                  </div>
                )
              }
            />
          </Card>
          <Card className="bg-white">
            <h2 className="mb-3 text-sm font-bold">Origem</h2>
            <SourceForm value={source} onChange={setSource} />
          </Card>
          <Card className="bg-white">
            {problems.blocking.length ? <ul className="mb-3 list-disc pl-5 text-sm text-alert">{problems.blocking.map((p) => <li key={p}>{p}</li>)}</ul> : null}
            {problems.notes.length ? <ul className="mb-3 list-disc pl-5 text-xs text-graphite-500">{problems.notes.map((p) => <li key={p}>{p}</li>)}</ul> : null}
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void saveEdit()} disabled={Boolean(busy) || Boolean(problems.blocking.length)}>Salvar alterações</Button>
              <Button variant="ghost" onClick={() => setEditing(false)}>Cancelar</Button>
            </div>
          </Card>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <Card className="bg-white">
            <QuestionProvenance question={q} />
            {detail.sourceDescription && !q.provenance?.declared ? <p className="mt-2 text-xs text-graphite-500">{detail.sourceDescription}</p> : null}
            <QuestionStem className="mt-4" questionId={q.id} stem={q.stem} assets={q.assets} alternatives={q.alternatives} />
            {q.type === 'COMPOSITE' ? (
              <ol className="mt-5 flex flex-col gap-5">
                {(q.parts ?? []).map((part) => (
                  <li key={part.id} className="rounded-2xl border border-surface-line p-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-graphite-500">Item {part.partLabel}</p>
                    <QuestionStem className="mt-2" questionId={part.id} stem={part.stem} assets={part.assets} />
                    {detail.answerable ? <QuestionResolution questionId={part.id} alternatives={part.alternatives} explanation={part.explanation} type={part.type} format={part.format} allowSimilarQuestion={false} /> : null}
                  </li>
                ))}
              </ol>
            ) : detail.answerable ? (
              <QuestionResolution questionId={q.id} alternatives={q.alternatives} explanation={q.explanation} type={q.type} format={q.format} allowSimilarQuestion={false} />
            ) : (
              <>
                {q.type === 'MULTIPLE_CHOICE' && q.alternatives.length ? (
                  <ol className="mt-4 flex flex-col gap-2">
                    {q.alternatives.map((a, i) => <li key={a.id ?? i} className="rounded-xl border border-surface-line px-3 py-2 text-sm"><span className="mr-2 font-bold">{String.fromCharCode(65 + i)}</span><AlternativeText questionId={q.id} text={a.text} /></li>)}
                  </ol>
                ) : null}
                <p className="mt-3 rounded-xl bg-surface-card p-3 text-xs text-graphite-500">Sem gabarito: resolva no quadro. Para ter correção automática, edite e marque a resposta.{detail.missing.length ? ` (${detail.missing.join(' ')})` : ''}</p>
              </>
            )}
          </Card>

          <Card className="bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold"><PenLine className="h-4 w-4" />Quadro da questão</h2>
              <Button size="sm" variant={board ? 'ghost' : 'primary'} onClick={() => setBoard((v) => !v)}>{board ? 'Fechar quadro' : 'Resolver questão'}</Button>
            </div>
            {board ? <div className="mt-3"><WhiteboardPanel target={{ kind: 'QUESTION', questionId: q.id }} meta={{}} height="min(70vh, 640px)" /></div> : null}
          </Card>

          <PublicationPanel detail={detail} onChange={setDetail} />
          <QuestionSolutions questionId={q.id} />
        </div>
      )}
    </Shell>
  );
}

/** Acervo particular da Captura Inteligente. */
export function MyQuestions() {
  const { questionId } = useParams();
  return questionId ? <PrivateDetail key={questionId} id={questionId} /> : <PrivateList />;
}
