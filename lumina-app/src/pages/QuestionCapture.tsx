import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, BookMarked, Camera, Crop, Eye, Loader2, Plus, RefreshCw, Save, ScanText, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CaptureShooter } from '@/components/capture/CaptureShooter';
import { CaptureQuestionForm } from '@/components/capture/CaptureQuestionForm';
import { FigureCropper } from '@/components/capture/FigureCropper';
import { SourceForm } from '@/components/capture/SourceForm';
import { AssetImage } from '@/components/question/QuestionStem';
import {
  apiAddCaptureImage,
  apiAddPrivateFigure,
  apiCreateCapture,
  apiDeleteCapture,
  apiGetCapture,
  apiListCaptures,
  apiProcessCapture,
  apiRemoveCaptureImage,
  apiReorderCaptureImages,
  apiSaveCapture,
  apiUpdatePrivateQuestion,
  captureImagePath,
} from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import {
  CAPTURE_MAX_PAGES,
  CAPTURE_STATUS_LABEL,
  capturePayload,
  figurePlaceholder,
  formFromReading,
  formProblems,
  INFERRED_LABEL,
  move,
  replaceFigurePlaceholders,
  VISUAL_LABEL,
  type Capture,
  type CaptureForm,
  type SourceDeclaration,
} from '@/lib/capture';

const token = () => getAccessToken() ?? '';
const POLL_MS = 2500;
const errorText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
const date = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

const STEPS = ['Fotografar', 'Reconhecer', 'Conferir', 'Salvar', 'Resolver ou compartilhar'];
function stepOf(capture: Capture | null, manual: boolean): number {
  if (!capture) return 0;
  if (capture.savedQuestionId) return 4;
  if (capture.status === 'PROCESSING') return 1;
  if (capture.status === 'COMPLETED' || capture.status === 'NEEDS_REVIEW' || manual) return 2;
  return 0;
}

function Steps({ current }: { current: number }) {
  return (
    <ol className="mb-6 flex flex-wrap gap-2 text-xs font-semibold" aria-label="Etapas">
      {STEPS.map((label, i) => (
        <li key={label} aria-current={i === current ? 'step' : undefined} className={`rounded-full px-3 py-1 ${i === current ? 'bg-primary text-graphite' : i < current ? 'bg-graphite text-white' : 'bg-white text-graphite-400'}`}>
          {i + 1}. {label}
        </li>
      ))}
    </ol>
  );
}

/** Lista de capturas em andamento e o botão para começar uma nova. */
function CaptureHome() {
  const navigate = useNavigate();
  const [captures, setCaptures] = useState<Capture[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiListCaptures(token())
      .then(setCaptures)
      .catch((e) => setError(errorText(e, 'Não foi possível carregar as capturas.')));
  }, []);

  async function start() {
    setBusy(true);
    setError('');
    try {
      const created = await apiCreateCapture(token());
      navigate(`/app/capturar-questao/${created.id}`);
    } catch (e) {
      setError(errorText(e, 'Não foi possível começar a captura.'));
      setBusy(false);
    }
  }

  const open = (captures ?? []).filter((c) => !c.savedQuestionId);
  return (
    <>
      <Card className="bg-white">
        <h2 className="text-lg font-bold">Nova captura</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-graphite-600">
          <li>Fotografe a questão (uma ou mais páginas, na ordem).</li>
          <li>A LuminIA lê o enunciado, as alternativas e as figuras, sem inventar nada: o que não der para ler fica marcado.</li>
          <li>Você confere tudo ao lado da foto, corrige e informa a origem.</li>
          <li>A questão vai para o seu acervo particular. Se quiser, envia para o banco compartilhado, que passa por revisão.</li>
        </ol>
        {error ? <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => void start()} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}Capturar questão</Button>
          <Link to="/app/capturar-questao/acervo" className="inline-flex h-12 items-center gap-2 rounded-full border border-surface-line bg-white px-6 text-sm font-semibold"><BookMarked className="h-4 w-4" />Meu acervo</Link>
        </div>
      </Card>
      {open.length ? (
        <Card className="mt-4 bg-white">
          <h2 className="text-sm font-bold">Capturas em andamento</h2>
          <ul className="mt-2 divide-y divide-surface-line">
            {open.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>{date(c.createdAt)} · {c.images.length} {c.images.length === 1 ? 'página' : 'páginas'} · {CAPTURE_STATUS_LABEL[c.status]}</span>
                <Link to={`/app/capturar-questao/${c.id}`} className="font-semibold text-primary-700 underline">Continuar</Link>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-graphite-400">Capturas não salvas são apagadas, com as fotos, depois de 30 dias.</p>
        </Card>
      ) : null}
    </>
  );
}

interface LocalFigure {
  n: number;
  dataUrl: string;
  alt: string;
}

function CaptureFlow({ id }: { id: string }) {
  const navigate = useNavigate();
  const [capture, setCapture] = useState<Capture | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [adding, setAdding] = useState(false);
  const [manual, setManual] = useState(false);
  const [form, setForm] = useState<CaptureForm | null>(null);
  const [source, setSource] = useState<SourceDeclaration | null>(null);
  const [figures, setFigures] = useState<LocalFigure[]>([]);
  const [cropping, setCropping] = useState(false);
  const [saveWarning, setSaveWarning] = useState('');

  const load = useCallback(async () => {
    try {
      const c = await apiGetCapture(token(), id);
      setCapture(c);
      return c;
    } catch (e) {
      setError(errorText(e, 'Não foi possível abrir a captura.'));
      return null;
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // Reconhecimento em segundo plano: consulta até terminar.
  useEffect(() => {
    if (capture?.status !== 'PROCESSING') return;
    const timer = window.setTimeout(() => void load(), POLL_MS);
    return () => window.clearTimeout(timer);
  }, [capture, load]);

  // Formulário nasce da leitura (uma vez), ou vazio no preenchimento manual.
  const reviewing = Boolean(capture && !capture.savedQuestionId && (capture.status === 'COMPLETED' || capture.status === 'NEEDS_REVIEW' || manual));
  useEffect(() => {
    if (!capture || !reviewing || form) return;
    setForm(formFromReading(capture.reading));
    setSource(capture.source ?? (capture.reading?.originalNumber && Number.isInteger(Number(capture.reading.originalNumber)) ? { kind: 'UNKNOWN', originalNumber: Number(capture.reading.originalNumber) } : null));
  }, [capture, reviewing, form]);

  async function act<T>(label: string, fn: () => Promise<T>, fallback: string): Promise<T | undefined> {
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

  async function addPage(dataUrl: string) {
    const updated = await apiAddCaptureImage(token(), id, dataUrl, 'image/jpeg');
    setCapture(updated);
    setAdding(false);
  }

  async function reorder(from: number, to: number) {
    if (!capture) return;
    const ids = move(capture.images.map((i) => i.id), from, to);
    const updated = await act('Reordenando…', () => apiReorderCaptureImages(token(), id, ids), 'Não foi possível reordenar.');
    if (updated) setCapture(updated);
  }

  async function removePage(imageId: string) {
    const updated = await act('Removendo…', () => apiRemoveCaptureImage(token(), id, imageId), 'Não foi possível remover a página.');
    if (updated) setCapture(updated);
  }

  async function recognize() {
    const updated = await act('Enviando para a LuminIA…', () => apiProcessCapture(token(), id), 'Não foi possível começar o reconhecimento.');
    if (updated) {
      setForm(null);
      setManual(false);
      setCapture(updated);
    }
  }

  async function discard() {
    if (!window.confirm('Descartar esta captura? As fotos enviadas serão apagadas.')) return;
    const ok = await act('Descartando…', () => apiDeleteCapture(token(), id), 'Não foi possível descartar.');
    if (ok !== undefined) navigate('/app/capturar-questao', { replace: true });
  }

  function addFigure(dataUrl: string, alt: string) {
    const n = (figures[figures.length - 1]?.n ?? 0) + 1;
    setFigures((f) => [...f, { n, dataUrl, alt }]);
    setForm((f) => (f ? { ...f, stem: `${f.stem.trimEnd()}\n\n${figurePlaceholder(n, alt || `Figura ${n}`)}\n` } : f));
  }

  const problems = form ? formProblems(form) : { blocking: [], notes: [] };
  const sourceMissing = !source;

  async function save() {
    if (!form || !source || problems.blocking.length) return;
    setSaveWarning('');
    const saved = await act('Salvando no seu acervo…', () => apiSaveCapture(token(), id, capturePayload(form), source), 'Não foi possível salvar.');
    if (!saved) return;
    // Figuras recortadas: envia e troca os marcadores pelo endereço definitivo.
    const used = figures.filter((f) => form.stem.includes(`(figura:${f.n})`));
    if (used.length) {
      setBusy('Enviando as figuras…');
      const ids = new Map<number, string>();
      const failed: number[] = [];
      for (const fig of used) {
        try {
          const asset = await apiAddPrivateFigure(token(), saved.question.id, fig.dataUrl, fig.alt || undefined);
          ids.set(fig.n, asset.id);
        } catch {
          failed.push(fig.n);
        }
      }
      try {
        if (ids.size) await apiUpdatePrivateQuestion(token(), saved.question.id, { question: { stem: replaceFigurePlaceholders(saved.question.stem, ids) } });
      } catch {
        failed.push(...ids.keys());
      }
      setBusy('');
      if (failed.length) setSaveWarning(`A questão foi salva, mas ${failed.length === 1 ? 'uma figura não foi enviada' : `${failed.length} figuras não foram enviadas`}. Abra a questão no acervo e adicione de novo.`);
    }
    await load();
  }

  const localImages = useMemo(() => Object.fromEntries(figures.map((f) => [`figura:${f.n}`, f.dataUrl])), [figures]);
  const pages = capture?.images ?? [];
  const pagePaths = pages.map((p, i) => ({ path: captureImagePath(id, p.id), label: `Página ${i + 1}` }));

  if (!capture) {
    return error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p> : <p className="flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />Abrindo…</p>;
  }

  const reading = capture.reading;
  return (
    <>
      <Steps current={stepOf(capture, manual)} />
      {error ? <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p> : null}
      {busy ? <p role="status" className="mb-4 flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />{busy}</p> : null}

      {/* 5. Salva: resolver ou compartilhar. */}
      {capture.savedQuestionId ? (
        <Card className="bg-white">
          <p className="text-lg font-bold">Questão salva no seu acervo</p>
          <p className="mt-1 text-sm text-graphite-600">Só você vê. Agora você pode resolver no quadro ou enviar para o banco compartilhado (passa por revisão).</p>
          {saveWarning ? <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{saveWarning}</p> : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to={`/app/capturar-questao/acervo/${capture.savedQuestionId}?quadro=1`} className="inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-graphite">Resolver questão</Link>
            <Link to={`/app/capturar-questao/acervo/${capture.savedQuestionId}#compartilhar`} className="inline-flex h-12 items-center gap-2 rounded-full border border-surface-line bg-white px-6 text-sm font-semibold">Compartilhar no banco</Link>
            <Button variant="ghost" onClick={() => navigate('/app/capturar-questao')}><Camera className="h-4 w-4" />Capturar outra</Button>
          </div>
        </Card>
      ) : null}

      {/* 1. Fotos. */}
      {!capture.savedQuestionId && !reviewing && capture.status !== 'PROCESSING' ? (
        <div className="flex flex-col gap-4">
          {pages.length ? (
            <Card className="bg-white">
              <h2 className="text-sm font-bold">Páginas da questão ({pages.length} de {CAPTURE_MAX_PAGES})</h2>
              <ol className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {pages.map((p, i) => (
                  <li key={p.id} className="rounded-xl border border-surface-line p-2">
                    <AssetImage path={captureImagePath(id, p.id)} alt={`Página ${i + 1}`} className="max-h-[220px]" />
                    <div className="mt-2 flex items-center justify-between text-xs">
                      <span className="font-semibold">Página {i + 1}</span>
                      <span className="flex gap-1">
                        <button type="button" className="rounded p-1 hover:bg-surface-card disabled:opacity-30" disabled={i === 0 || Boolean(busy)} onClick={() => void reorder(i, i - 1)} aria-label={`Mover página ${i + 1} para antes`}><ArrowUp className="h-4 w-4" /></button>
                        <button type="button" className="rounded p-1 hover:bg-surface-card disabled:opacity-30" disabled={i === pages.length - 1 || Boolean(busy)} onClick={() => void reorder(i, i + 1)} aria-label={`Mover página ${i + 1} para depois`}><ArrowDown className="h-4 w-4" /></button>
                        <button type="button" className="rounded p-1 text-alert hover:bg-alert/10" disabled={Boolean(busy)} onClick={() => void removePage(p.id)} aria-label={`Remover página ${i + 1}`}><Trash2 className="h-4 w-4" /></button>
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          ) : null}

          {capture.status === 'FAILED' ? (
            <Card className="border-red-200 bg-red-50" role="alert">
              <p className="flex items-center gap-2 font-semibold text-red-800"><AlertTriangle className="h-4 w-4" />Não deu para reconhecer a questão</p>
              <p className="mt-1 text-sm text-red-700">{capture.error}</p>
              <p className="mt-1 text-xs text-red-700">{capture.attemptsLeft ? `Você ainda pode tentar ${capture.attemptsLeft === 1 ? 'mais 1 vez' : `mais ${capture.attemptsLeft} vezes`} (se a leitura falhar, o uso não é descontado).` : 'Esta captura chegou ao limite de tentativas.'}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setManual(true)}>Digitar a questão eu mesmo</Button>
              </div>
            </Card>
          ) : null}

          {adding || !pages.length ? (
            <CaptureShooter pageNumber={pages.length + 1} pagesSoFar={pages.length} onPage={addPage} onCancel={pages.length ? () => setAdding(false) : undefined} />
          ) : null}

          {pages.length ? (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void recognize()} disabled={Boolean(busy) || capture.attemptsLeft === 0}><ScanText className="h-4 w-4" />{capture.status === 'FAILED' ? 'Tentar reconhecer de novo' : 'Reconhecer questão'}</Button>
              {!adding && pages.length < CAPTURE_MAX_PAGES ? <Button variant="outline" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Adicionar página</Button> : null}
              <Button variant="ghost" onClick={() => void discard()}><Trash2 className="h-4 w-4" />Descartar</Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 2. Reconhecendo. */}
      {capture.status === 'PROCESSING' ? (
        <Card className="bg-white" role="status" aria-live="polite">
          <div className="flex items-center gap-3">
            <Loader2 className="h-5 w-5 animate-spin text-primary-700" />
            <div>
              <p className="font-semibold">A LuminIA está lendo a questão…</p>
              <p className="text-sm text-graphite-500">Costuma levar menos de um minuto. Você pode sair desta tela: a captura continua em “Capturas em andamento”.</p>
            </div>
          </div>
        </Card>
      ) : null}

      {/* 3 e 4. Conferir e salvar, com a foto ao lado. */}
      {reviewing && form ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <aside className="lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
            <Card className="bg-white">
              <p className="mb-2 flex items-center gap-2 text-sm font-bold"><Eye className="h-4 w-4" />Foto original</p>
              <div className="flex flex-col gap-3">
                {pages.map((p, i) => <AssetImage key={p.id} path={captureImagePath(id, p.id)} alt={`Página ${i + 1} da foto original`} className="max-h-[80vh]" />)}
                {!pages.length ? <p className="text-sm text-graphite-500">Sem fotos.</p> : null}
              </div>
            </Card>
          </aside>
          <div className="flex flex-col gap-4">
            {reading ? (
              <Card className={`${reading.needsReview ? 'border-amber-200 bg-amber-50' : 'bg-white'}`}>
                <p className="text-sm font-bold">{reading.needsReview ? 'Confira com atenção' : 'Leitura concluída'} · confiança {Math.round(reading.confidence * 100)}%</p>
                <p className="mt-1 text-xs text-graphite-600">A LuminIA só transcreve o que está na foto. Ela não marca resposta e não garante que leu tudo certo: compare com a imagem ao lado.</p>
                {reading.illegible.length ? (
                  <div className="mt-2 text-sm"><p className="font-semibold text-amber-800">Trechos que não deu para ler (aparecem como [ilegível]):</p><ul className="list-disc pl-5 text-amber-900">{reading.illegible.map((t, i) => <li key={i}>{t}</li>)}</ul></div>
                ) : null}
                {reading.visuals.length ? (
                  <div className="mt-2 text-sm">
                    <p className="font-semibold">Elementos visuais encontrados</p>
                    <ul className="list-disc pl-5 text-graphite-700">
                      {reading.visuals.map((v, i) => (
                        <li key={i}>{VISUAL_LABEL[v.kind]} (página {v.page}): {v.description}{v.transcribed ? ' · já transcrito no texto' : v.required ? ' · necessário para resolver: recorte a figura' : ''}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {reading.alternatives.some((a) => !a.complete) ? <p className="mt-2 text-sm text-amber-800">Alguma alternativa pode estar cortada na foto. Confira.</p> : null}
                {reading.inferred.length ? <p className="mt-2 text-xs text-graphite-500">Sugerido pela LuminIA (não estava escrito): {reading.inferred.map((f) => INFERRED_LABEL[f] ?? f).join(', ')}.</p> : null}
                {reading.warnings.length ? <ul className="mt-2 list-disc pl-5 text-xs text-graphite-600">{reading.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul> : null}
              </Card>
            ) : (
              <Card className="bg-white"><p className="text-sm text-graphite-600">Digite a questão olhando a foto. Nada foi preenchido pela LuminIA.</p></Card>
            )}

            <Card className="bg-white">
              <h2 className="mb-3 text-sm font-bold">Questão</h2>
              <CaptureQuestionForm
                value={form}
                onChange={setForm}
                localImages={localImages}
                inferred={reading?.inferred}
                figureTools={
                  cropping ? (
                    <FigureCropper pages={pagePaths} onFigure={addFigure} onClose={() => setCropping(false)} />
                  ) : (
                    <div>
                      <Button size="sm" variant="outline" onClick={() => setCropping(true)}><Crop className="h-4 w-4" />Recortar figura da foto</Button>
                      {figures.length ? <span className="ml-2 text-xs text-graphite-500">{figures.length === 1 ? '1 figura' : `${figures.length} figuras`} no enunciado (enviadas ao salvar).</span> : null}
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
              {problems.blocking.length || sourceMissing ? (
                <ul className="mb-3 list-disc pl-5 text-sm text-alert">
                  {problems.blocking.map((p) => <li key={p}>{p}</li>)}
                  {sourceMissing ? <li>Informe a origem (ou “Não sei a origem”).</li> : null}
                </ul>
              ) : null}
              {problems.notes.length ? <ul className="mb-3 list-disc pl-5 text-xs text-graphite-500">{problems.notes.map((p) => <li key={p}>{p}</li>)}</ul> : null}
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void save()} disabled={Boolean(busy) || Boolean(problems.blocking.length) || sourceMissing}><Save className="h-4 w-4" />Salvar no meu acervo</Button>
                {capture.attemptsLeft > 0 && pages.length ? <Button variant="ghost" onClick={() => void recognize()} disabled={Boolean(busy)}><RefreshCw className="h-4 w-4" />Reconhecer de novo</Button> : null}
                <Button variant="ghost" onClick={() => void discard()}><Trash2 className="h-4 w-4" />Descartar</Button>
              </div>
              <p className="mt-2 text-xs text-graphite-400">Nada é publicado automaticamente. No acervo, só você vê a questão.</p>
            </Card>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** Captura Inteligente de Questões (docs/CAPTURA_INTELIGENTE.md). */
export function QuestionCapture() {
  const { captureId } = useParams();
  return (
    <main className="min-h-screen bg-surface-card px-4 py-8 text-graphite sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link to={captureId ? '/app/capturar-questao' : '/app/questoes'} className="inline-flex items-center gap-2 text-sm font-semibold"><ArrowLeft size={16} />{captureId ? 'Capturas' : 'Banco de questões'}</Link>
        <header className="my-6">
          <p className="flex items-center gap-2 text-primary-700"><Camera size={20} />Captura Inteligente</p>
          <h1 className="mt-2 text-3xl font-bold">Capturar questão</h1>
          <p className="mt-2 text-graphite-500">Fotografe uma questão de prova, livro ou lista, confira o que a LuminIA leu e guarde no seu acervo para resolver.</p>
        </header>
        {captureId ? <CaptureFlow key={captureId} id={captureId} /> : <CaptureHome />}
      </div>
    </main>
  );
}
