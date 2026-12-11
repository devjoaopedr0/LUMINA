import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Check, Crop, FileText, FileUp, Loader2, RefreshCw, ScanText, Send, Square } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { BankQuestionEditor } from '@/components/exam-bank/BankQuestionEditor';
import { FigureCropper } from '@/components/capture/FigureCropper';
import {
  ApiError,
  apiExamBankAnswerKey,
  apiExamBankCatalog,
  apiExamBankStatus,
  apiImportFigure,
  apiImportStatus,
  apiPutImportPage,
  apiQuestionAssetUrl,
  apiReadAnswerKeyImages,
  apiReadImportPage,
  apiStartImport,
  importPagePath,
} from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { paperLabel, parseAnswerKeyText, type AnswerKeyReport, type BankBoard } from '@/lib/exam-bank';
import {
  answerKeyFromPdfText,
  figureLabel,
  importSummary,
  missingNumbers,
  PAGE_STATUS_LABEL,
  pagesToRead,
  pagesToUpload,
  runPool,
  type ImportFigure,
  type ImportQuestion,
  type ImportStatus,
} from '@/lib/exam-import';
import { openPdf, pageText, renderPage } from '@/lib/pdf-pages';
import { fileToRaster, rasterToJpeg } from '@/lib/doc-scanner-canvas';
import { STATUS_LABEL, TYPE_LABEL } from '@/lib/question-formats';

const input = 'rounded-xl border border-surface-line bg-white px-3 py-2 text-sm';
const errorText = (e: unknown, fallback: string) => (e instanceof ApiError || e instanceof Error ? e.message : fallback);
/** Leituras ao mesmo tempo: rápido sem estourar a cota da IA. */
const READ_CONCURRENCY = 2;

/** Imagem de uma página da prova (rota autenticada). */
function PageImage({ paperId, pageNumber }: { paperId: string; pageNumber: number }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let alive = true;
    let current = '';
    apiQuestionAssetUrl(getAccessToken() ?? '', importPagePath(paperId, pageNumber))
      .then((u) => {
        current = u;
        if (alive) setUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (current) URL.revokeObjectURL(current);
    };
  }, [paperId, pageNumber]);
  if (!url) return <p className="flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />Abrindo a página {pageNumber}…</p>;
  return <img src={url} alt={`Página ${pageNumber} da prova`} className="w-full rounded-xl border border-surface-line" />;
}

/**
 * Importação de uma prova em PDF para um caderno do Banco Multibancas
 * (docs/IMPORTACAO_PROVAS.md): envia as páginas, a LuminIA lê, a equipe
 * recorta as figuras, aplica o gabarito oficial e revisa cada questão.
 */
export function ExamImport() {
  const { paperId = '' } = useParams();
  const token = getAccessToken() ?? '';
  const [status, setStatus] = useState<ImportStatus | null>(null);
  const [boards, setBoards] = useState<BankBoard[]>([]);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [working, setWorking] = useState<'upload' | 'read' | null>(null);
  const stopRef = useRef(false);
  const [sourceUrl, setSourceUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [figure, setFigure] = useState<{ question: ImportQuestion; figure: ImportFigure } | null>(null);
  const [editing, setEditing] = useState<ImportQuestion | null>(null);
  const [lastRead, setLastRead] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const next = await apiImportStatus(token, paperId);
      setStatus(next);
      setSourceUrl((current) => current || next.paper.pdfUrl || '');
      return next;
    } catch (e) {
      setError(errorText(e, 'Não foi possível abrir a importação.'));
      return null;
    }
  }, [paperId, token]);
  useEffect(() => {
    void load();
    apiExamBankCatalog(token).then(setBoards).catch(() => undefined);
  }, [load, token]);

  const summary = useMemo(() => (status ? importSummary(status) : null), [status]);
  const missing = useMemo(() => (status ? missingNumbers(status.questions.map((q) => q.number)) : []), [status]);

  /** PDF → páginas (imagem + texto) → API, só as que faltam. */
  async function upload() {
    if (!file) return setError('Escolha o PDF da prova.');
    setError('');
    setWorking('upload');
    stopRef.current = false;
    try {
      setProgress('Abrindo o PDF…');
      const doc = await openPdf(file);
      let current = status;
      if (!current?.paper.totalPages || current.paper.totalPages !== doc.numPages || (sourceUrl.trim() && sourceUrl.trim() !== current.paper.pdfUrl)) {
        current = await apiStartImport(token, paperId, { totalPages: doc.numPages, sourceUrl: sourceUrl.trim() || undefined, fileName: file.name });
        setStatus(current);
      }
      const todo = pagesToUpload(doc.numPages, current.pages);
      for (const [i, pageNumber] of todo.entries()) {
        if (stopRef.current) break;
        setProgress(`Enviando a página ${pageNumber} (${i + 1} de ${todo.length})…`);
        const page = await renderPage(doc, pageNumber);
        await apiPutImportPage(token, paperId, pageNumber, { dataBase64: page.dataUrl, mimeType: 'image/jpeg', text: page.text, width: page.width, height: page.height });
      }
      await doc.close();
      await load();
      setProgress('');
    } catch (e) {
      setError(errorText(e, 'Não foi possível enviar as páginas.'));
      setProgress('');
      await load();
    } finally {
      setWorking(null);
    }
  }

  /** A LuminIA lê as páginas que faltam (ou as indicadas), duas por vez. */
  async function read(only?: number[]) {
    if (!status) return;
    const todo = only ?? pagesToRead(status.pages);
    if (!todo.length) return;
    setError('');
    setWorking('read');
    stopRef.current = false;
    const notes: string[] = [];
    let done = 0;
    setProgress(`Lendo ${todo.length} página(s)…`);
    try {
      await runPool(
        todo,
        READ_CONCURRENCY,
        async (pageNumber) => {
          setStatus((s) => (s ? { ...s, pages: s.pages.map((p) => (p.pageNumber === pageNumber ? { ...p, readStatus: 'READING' } : p)) } : s));
          try {
            const result = await apiReadImportPage(token, paperId, pageNumber);
            if (result.error) notes.push(`Página ${pageNumber}: ${result.error}`);
            for (const f of result.failed) notes.push(`Questão ${f.number}: ${f.message}`);
          } catch (e) {
            const message = errorText(e, 'a leitura falhou.');
            notes.push(`Página ${pageNumber}: ${message}`);
            // Sem resposta da API, a página não pode ficar presa em "Lendo…".
            setStatus((s) => (s ? { ...s, pages: s.pages.map((p) => (p.pageNumber === pageNumber && p.readStatus === 'READING' ? { ...p, readStatus: 'FAILED', readError: message } : p)) } : s));
          }
          done += 1;
          setProgress(`Lidas ${done} de ${todo.length} página(s)…`);
          await load();
        },
        () => stopRef.current,
      );
    } finally {
      setLastRead(notes);
      setProgress('');
      setWorking(null);
      await load();
    }
  }

  async function saveFigure(question: ImportQuestion, fig: ImportFigure, dataUrl: string, alt: string) {
    await apiImportFigure(token, paperId, question.number, { index: fig.index, dataBase64: dataUrl, mimeType: 'image/jpeg', alt: alt || fig.description });
    await load();
  }

  if (!status) {
    return (
      <main className="min-h-screen bg-surface-card px-5 py-8 sm:px-8">
        <div className="mx-auto max-w-6xl">
          {error ? <p role="alert" className="text-sm text-alert">{error}</p> : <p role="status" className="flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />Abrindo a importação…</p>}
        </div>
      </main>
    );
  }

  const paper = status.paper;
  const pagesMissing = paper.totalPages ? paper.totalPages - status.pages.length : 0;
  const readable = pagesToRead(status.pages);

  return (
    <main className="min-h-screen bg-surface-card px-5 py-8 text-graphite sm:px-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <Link to="/app/banco-multibancas" className="inline-flex items-center gap-1 text-sm font-semibold text-graphite-500 hover:text-graphite"><ArrowLeft className="h-4 w-4" />Banco Multibancas</Link>
        <header>
          <p className="text-sm font-semibold text-primary-700">Importar prova em PDF</p>
          <h1 className="text-2xl font-bold">{paper.examName}</h1>
          <p className="text-sm text-graphite-500">{paperLabel(paper)}{paper.fileName ? ` · ${paper.fileName}` : ''}</p>
        </header>

        {error ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
        {progress ? <p role="status" className="flex items-center gap-2 rounded-xl bg-white p-3 text-sm"><Loader2 className="h-4 w-4 animate-spin" />{progress}</p> : null}

        {summary && paper.totalPages ? (
          <Card className="grid grid-cols-2 gap-3 bg-white text-sm sm:grid-cols-4">
            <div><p className="text-xs text-graphite-500">Páginas lidas</p><p className="text-lg font-bold">{summary.read} de {summary.total}</p></div>
            <div><p className="text-xs text-graphite-500">Questões encontradas</p><p className="text-lg font-bold">{summary.questions}</p></div>
            <div><p className="text-xs text-graphite-500">Figuras por recortar</p><p className={`text-lg font-bold ${summary.figuresPending ? 'text-alert' : ''}`}>{summary.figuresPending}</p></div>
            <div><p className="text-xs text-graphite-500">Sem resposta</p><p className={`text-lg font-bold ${summary.withoutAnswer ? 'text-alert' : ''}`}>{summary.withoutAnswer}</p></div>
          </Card>
        ) : null}

        {/* 1. PDF */}
        <Card className="bg-white">
          <h2 className="flex items-center gap-2 font-bold"><FileUp className="h-5 w-5" />1. PDF da prova</h2>
          <p className="mt-1 text-sm text-graphite-500">
            Use o PDF oficial, baixado do site da banca, e informe o link. O arquivo não vai inteiro para o servidor: o navegador transforma cada página em imagem e texto e envia uma por vez.
          </p>
          {paper.totalPages && !pagesMissing ? (
            <p className="mt-3 flex items-center gap-2 text-sm text-success"><Check className="h-4 w-4" />{paper.totalPages} páginas enviadas.</p>
          ) : paper.totalPages ? (
            <p className="mt-3 text-sm text-alert">Faltam {pagesMissing} de {paper.totalPages} páginas. Escolha o mesmo PDF para continuar de onde parou.</p>
          ) : null}
          <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <label className="text-sm">
              <span className="mb-1 block text-xs font-semibold text-graphite-600">Arquivo PDF</span>
              <input type="file" accept="application/pdf,.pdf" className={`${input} w-full`} onChange={(e) => setFile(e.target.files?.[0] ?? null)} disabled={Boolean(working)} />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-semibold text-graphite-600">Link oficial do PDF</span>
              <input type="url" className={`${input} w-full`} placeholder="https://…" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} disabled={Boolean(working)} />
            </label>
            <div className="flex items-end gap-2">
              {working === 'upload' ? (
                <Button type="button" variant="outline" onClick={() => (stopRef.current = true)}><Square className="h-4 w-4" />Parar</Button>
              ) : (
                <Button type="button" onClick={() => void upload()} disabled={!file || Boolean(working)}><FileUp className="h-4 w-4" />{paper.totalPages ? 'Enviar páginas' : 'Enviar PDF'}</Button>
              )}
            </div>
          </div>
        </Card>

        {/* 2. Leitura */}
        {status.pages.length ? (
          <Card className="bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-bold"><ScanText className="h-5 w-5" />2. Leitura pela LuminIA</h2>
              {working === 'read' ? (
                <Button type="button" variant="outline" onClick={() => (stopRef.current = true)}><Square className="h-4 w-4" />Parar depois das páginas em andamento</Button>
              ) : (
                <Button type="button" onClick={() => void read()} disabled={!readable.length || Boolean(working)}><ScanText className="h-4 w-4" />{readable.length ? `Ler ${readable.length} página(s)` : 'Todas lidas'}</Button>
              )}
            </div>
            <p className="mt-1 text-sm text-graphite-500">
              A LuminIA lê cada página junto com a anterior e a seguinte, para pegar textos de apoio e questões que continuam. Ela transcreve sem resolver e sem marcar resposta. Cada questão vira um rascunho ligado a este caderno.
            </p>
            {missing.length ? (
              <p className="mt-2 flex items-start gap-2 rounded-xl bg-alert/10 p-2 text-sm text-alert"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />Faltam na sequência: {missing.slice(0, 30).join(', ')}{missing.length > 30 ? '…' : ''}. Leia de novo a página delas ou cadastre à mão.</p>
            ) : null}
            {lastRead.length ? (
              <ul className="mt-2 list-disc pl-5 text-xs text-alert">{lastRead.slice(0, 20).map((n) => <li key={n}>{n}</li>)}</ul>
            ) : null}
            <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
              {status.pages.map((p) => (
                <li key={p.pageNumber} className="flex flex-wrap items-center gap-2 rounded-lg px-2 py-1 hover:bg-surface-card">
                  <span className="w-20 font-semibold">Página {p.pageNumber}</span>
                  <span className={`text-xs ${p.readStatus === 'FAILED' ? 'text-alert' : p.readStatus === 'DONE' ? 'text-success' : 'text-graphite-500'}`}>{PAGE_STATUS_LABEL[p.readStatus]}</span>
                  {p.questionNumbers.length ? <span className="text-xs text-graphite-500">questões {p.questionNumbers.join(', ')}</span> : p.readStatus === 'DONE' ? <span className="text-xs text-graphite-400">{p.notes ?? 'sem questões'}</span> : null}
                  {p.readError ? <span className="w-full text-xs text-alert">{p.readError}</span> : null}
                  {p.skipped.map((s) => <span key={s} className="w-full text-xs text-alert">{s}</span>)}
                  {p.coverageWarning ? <span role="alert" className="w-full text-xs font-medium text-alert">{p.coverageWarning}</span> : null}
                  {p.readStatus === 'DONE' || p.readStatus === 'FAILED' ? (
                    <button type="button" className="ml-auto text-xs font-semibold text-primary-700 underline disabled:opacity-50" disabled={Boolean(working)} onClick={() => void read([p.pageNumber])}><RefreshCw className="mr-1 inline h-3 w-3" />Ler de novo</button>
                  ) : null}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        {/* 3. Questões */}
        {status.questions.length ? (
          <Card className="bg-white">
            <h2 className="flex items-center gap-2 font-bold"><FileText className="h-5 w-5" />3. Conferir as questões</h2>
            <p className="mt-1 text-sm text-graphite-500">Recorte as figuras (a caixa já vem marcada) e revise cada questão olhando a página. Uma página lida de novo só substitui o rascunho que ninguém editou.</p>
            <ul className="mt-3 flex flex-col gap-2">
              {status.questions.map((q) => {
                const pending = q.figures.filter((f) => f.required && !f.done);
                return (
                  <li key={q.questionId} className="rounded-xl border border-surface-line p-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-full bg-graphite px-2 py-0.5 font-bold text-white">{q.number}</span>
                      <span className="text-graphite-500">pág. {q.pageNumber}</span>
                      <span className="rounded-full bg-graphite/5 px-2 py-0.5">{TYPE_LABEL[q.type]}</span>
                      <span className="rounded-full bg-graphite/5 px-2 py-0.5">{q.subject}{q.topic ? ` · ${q.topic}` : ''}</span>
                      <span className="text-graphite-500">{STATUS_LABEL[q.status]}</span>
                      {q.type === 'MULTIPLE_CHOICE' && !q.hasAnswer ? <span className="rounded-full bg-alert/10 px-2 py-0.5 font-semibold text-alert">sem resposta</span> : null}
                      {q.needsReview ? <span className="rounded-full bg-alert/10 px-2 py-0.5 font-semibold text-alert">conferir leitura</span> : null}
                    </div>
                    <p className="mt-1 text-sm text-graphite-600">{q.excerpt}</p>
                    {q.warnings.length ? <ul className="mt-1 list-disc pl-5 text-xs text-graphite-500">{q.warnings.map((w) => <li key={w}>{w}</li>)}</ul> : null}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {pending.map((f) => (
                        <Button key={f.index} type="button" size="sm" variant="outline" onClick={() => setFigure({ question: q, figure: f })}><Crop className="h-4 w-4" />{figureLabel(f)}</Button>
                      ))}
                      <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(q)}>Revisar e editar</Button>
                    </div>
                    {figure?.question.questionId === q.questionId ? (
                      <div className="mt-3">
                        <FigureCropper
                          key={`${q.questionId}-${figure.figure.index}`}
                          pages={[...new Set([figure.figure.pageNumber, q.pageNumber])].map((n) => ({ path: importPagePath(paperId, n), label: `Página ${n}` }))}
                          start={{ page: 0, box: figure.figure.box }}
                          defaultAlt={figure.figure.description}
                          onFigure={(dataUrl, alt) => saveFigure(q, figure.figure, dataUrl, alt)}
                          onClose={() => setFigure(null)}
                        />
                      </div>
                    ) : null}
                    {editing?.questionId === q.questionId ? (
                      <div className="mt-3 grid gap-3 lg:grid-cols-2">
                        <div className="lg:sticky lg:top-4 lg:self-start"><PageImage paperId={paperId} pageNumber={q.pageNumber} /></div>
                        <BankQuestionEditor boards={boards} questionId={q.questionId} onClose={() => { setEditing(null); void load(); }} onSaved={() => void load()} />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : null}

        {/* 4. Gabarito */}
        {status.questions.length ? <AnswerKey paperId={paperId} status={status} onApplied={() => void load()} /> : null}

        {/* 5. Revisão */}
        {status.questions.length ? <SendToReview status={status} onSent={() => void load()} /> : null}
      </div>
    </main>
  );
}

/** Gabarito oficial: colado como texto ou lido do PDF/imagem pela LuminIA, conferido antes de aplicar. */
function AnswerKey({ paperId, status, onApplied }: { paperId: string; status: ImportStatus; onApplied: () => void }) {
  const token = getAccessToken() ?? '';
  const [text, setText] = useState(() =>
    status.paper.answerKey
      ? Object.entries(status.paper.answerKey).map(([n, p]) => `${n} ${p === null ? 'X' : String.fromCharCode(64 + p)}`).join('\n')
      : '',
  );
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notes, setNotes] = useState<string | null>(null);
  const [report, setReport] = useState<AnswerKeyReport | null>(null);
  const parsed = useMemo(() => parseAnswerKeyText(text), [text]);
  const numbers = new Set(status.questions.map((q) => String(q.number)));
  const outside = Object.keys(parsed.answers).filter((n) => !numbers.has(n));

  async function readFile(file: File | undefined) {
    if (!file) return;
    setBusy('Lendo o gabarito…');
    setError('');
    try {
      const images: string[] = [];
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const doc = await openPdf(file);
        try {
          // PDF oficial com texto: o gabarito sai direto dele, exato e sem IA.
          const pages = Math.min(3, doc.numPages);
          let pdfText = '';
          for (let n = 1; n <= pages; n++) pdfText += `${await pageText(doc, n)}\n`;
          const fromText = answerKeyFromPdfText(pdfText, status.questions.map((q) => q.number));
          if (fromText) {
            setText(Object.entries(fromText.answers).sort((a, b) => Number(a[0]) - Number(b[0])).map(([n, a]) => `${n} ${a}`).join('\n'));
            setNotes(
              `Lido do texto do PDF, sem IA: ${Object.keys(fromText.answers).length} resposta(s).` +
                (fromText.ambiguous.length ? ` Com mais de uma resposta (confira e acrescente à mão): ${fromText.ambiguous.join(', ')}.` : ''),
            );
            return;
          }
          for (let n = 1; n <= pages; n++) images.push((await renderPage(doc, n)).dataUrl);
        } finally {
          await doc.close();
        }
      } else {
        images.push(rasterToJpeg(await fileToRaster(file, 1800), 1_000_000));
      }
      const result = await apiReadAnswerKeyImages(token, paperId, images);
      setText(Object.entries(result.answers).sort((a, b) => Number(a[0]) - Number(b[0])).map(([n, a]) => `${n} ${a === 'ANULADA' ? 'X' : a}`).join('\n'));
      setNotes(result.notes);
    } catch (e) {
      setError(errorText(e, 'Não foi possível ler o gabarito.'));
    } finally {
      setBusy('');
    }
  }

  async function apply() {
    if (parsed.invalid.length) return setError(`Não entendi: ${parsed.invalid.slice(0, 5).join(', ')}`);
    setBusy('Aplicando…');
    setError('');
    try {
      setReport(await apiExamBankAnswerKey(token, paperId, parsed.answers));
      onApplied();
    } catch (e) {
      setError(errorText(e, 'Não foi possível aplicar o gabarito.'));
    } finally {
      setBusy('');
    }
  }

  return (
    <Card className="bg-white">
      <h2 className="flex items-center gap-2 font-bold"><Check className="h-5 w-5" />4. Gabarito oficial</h2>
      <p className="mt-1 text-sm text-graphite-500">
        Cole o gabarito (uma por linha: “91 C”, “92 A”, “93 X” para anulada) ou envie o PDF ou a foto do gabarito oficial para a LuminIA ler. Confira antes de aplicar: a questão sem resposta recebe a oficial; a que já tem resposta diferente fica como contestada para revisão.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-surface-line px-3 py-2 text-sm font-semibold hover:bg-surface-card">
          <FileUp className="h-4 w-4" />Ler PDF ou foto do gabarito
          <input type="file" accept="application/pdf,.pdf,image/jpeg,image/png" className="sr-only" onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ''; }} disabled={Boolean(busy)} />
        </label>
        {busy ? <span className="flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />{busy}</span> : null}
      </div>
      {notes ? <p className="mt-2 text-xs text-graphite-500">Observação da leitura: {notes}</p> : null}
      <textarea className={`${input} mt-2 w-full font-mono`} rows={6} value={text} onChange={(e) => setText(e.target.value)} aria-label="Gabarito oficial" />
      <p className="mt-1 text-xs text-graphite-500">
        {Object.keys(parsed.answers).length} resposta(s){outside.length ? ` · ${outside.length} sem questão neste caderno (${outside.slice(0, 8).join(', ')})` : ''}
        {parsed.invalid.length ? ` · não entendi: ${parsed.invalid.slice(0, 5).join(', ')}` : ''}
      </p>
      <Button type="button" className="mt-2" size="sm" onClick={() => void apply()} disabled={!Object.keys(parsed.answers).length || Boolean(busy)}><Check className="h-4 w-4" />Conferir e aplicar</Button>
      {error ? <p role="alert" className="mt-2 text-sm text-alert">{error}</p> : null}
      {report ? (
        <ul className="mt-2 text-xs">
          <li className="text-success">Respostas preenchidas: {report.filled?.join(', ') || '—'}</li>
          <li className="text-success">Conferidas: {report.confirmed.filter((n) => !report.filled?.includes(n)).join(', ') || '—'}</li>
          <li className="text-alert">Divergentes (revisar): {report.disputed.join(', ') || '—'}</li>
          <li>Anuladas: {report.annulled.join(', ') || '—'}</li>
          <li className="text-graphite-500">Sem questão cadastrada: {report.withoutQuestion.join(', ') || '—'}</li>
        </ul>
      ) : null}
    </Card>
  );
}

/** Envia para a fila de revisão as questões prontas: com resposta e sem figura pendente. */
function SendToReview({ status, onSent }: { status: ImportStatus; onSent: () => void }) {
  const token = getAccessToken() ?? '';
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const ready = status.questions.filter((q) => q.status === 'DRAFT' && (q.type !== 'MULTIPLE_CHOICE' || q.hasAnswer) && !q.figures.some((f) => f.required && !f.done));
  const blocked = status.questions.filter((q) => q.status === 'DRAFT').length - ready.length;

  async function send() {
    setBusy(true);
    setMessage('');
    let sent = 0;
    const failed: number[] = [];
    for (const q of ready) {
      try {
        await apiExamBankStatus(token, q.questionId, 'IN_REVIEW');
        sent += 1;
      } catch {
        failed.push(q.number);
      }
    }
    setMessage(`${sent} questão(ões) enviadas para revisão.${failed.length ? ` Não foram: ${failed.join(', ')}.` : ''}`);
    setBusy(false);
    onSent();
  }

  return (
    <Card className="bg-white">
      <h2 className="flex items-center gap-2 font-bold"><Send className="h-5 w-5" />5. Enviar para revisão</h2>
      <p className="mt-1 text-sm text-graphite-500">
        Nada chega aos alunos sem a aprovação na fila “Questões e revisão”. {ready.length} rascunho(s) pronto(s) para enviar{blocked > 0 ? `; ${blocked} ainda sem resposta ou com figura por recortar` : ''}.
      </p>
      <Button type="button" className="mt-2" size="sm" onClick={() => void send()} disabled={!ready.length || busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Enviar {ready.length} para revisão</Button>
      {message ? <p role="status" className="mt-2 text-sm">{message}</p> : null}
    </Card>
  );
}
