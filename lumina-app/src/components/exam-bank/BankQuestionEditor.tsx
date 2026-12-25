import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, History, ImagePlus, Loader2, Plus, Save, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { AlternativeText, AnswerText, QuestionStem } from '@/components/question/QuestionStem';
import {
  ApiError,
  apiExamBankAddAsset,
  apiExamBankEdition,
  apiExamBankRemoveAsset,
  apiExamBankRevisions,
  apiExamBankSaveQuestion,
  apiGetQuestion,
  apiListSubjects,
  type Question,
  type Subject,
} from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import {
  bankPayloadFrom,
  describeChanges,
  emptyAlternatives,
  fileToBase64,
  nextPartLabel,
  ORIGIN_OPTIONS,
  paperLabel,
  REVISION_LABEL,
  type AlternativeForm,
  type BankBoard,
  type BankEdition,
  type BankQuestionForm,
  type BankRevision,
  type PartForm,
} from '@/lib/exam-bank';
import {
  ANSWER_STATUS_LABEL,
  answerDataFrom,
  answerEditorFrom,
  editorSum,
  emptyAnswerEditor,
  twoDigits,
  TYPE_LABEL,
  type AnswerEditor,
  type QuestionAnswerStatus,
  type QuestionType,
} from '@/lib/question-formats';
import { positionLetter } from '@/lib/question-labels';
import { insertAtCursor } from '@/lib/exam-import';

const input = 'w-full rounded-xl border border-surface-line bg-white px-3 py-2 text-sm';
const label = 'mb-1 block text-xs font-semibold text-graphite-600';

function emptyForm(): BankQuestionForm {
  return {
    type: 'MULTIPLE_CHOICE',
    subject: '',
    topic: '',
    difficulty: 'MEDIA',
    examId: '',
    paperId: '',
    examNumber: '',
    pageNumber: '',
    stem: '',
    explanation: '',
    sourceType: 'OFFICIAL',
    sourceName: '',
    sourceUrl: '',
    license: '',
    answerStatus: 'UNVERIFIED',
    alternatives: emptyAlternatives(),
    answer: emptyAnswerEditor(),
    parts: [],
  };
}

const altForm = (q: Question): AlternativeForm[] =>
  q.alternatives.length ? q.alternatives.map((a) => ({ text: a.text, isCorrect: Boolean(a.isCorrect), explanation: a.explanation ?? '' })) : emptyAlternatives();

/** Questão da API (visão de autor) → formulário. */
function formFrom(q: Question): BankQuestionForm {
  const type = q.type ?? 'MULTIPLE_CHOICE';
  return {
    type,
    subject: q.subject,
    topic: q.topic,
    difficulty: q.difficulty,
    examId: q.examId ?? '',
    paperId: q.provenance?.paperId ?? '',
    examNumber: q.provenance?.originalNumber ? String(q.provenance.originalNumber) : q.examNumber ? String(q.examNumber) : '',
    pageNumber: q.provenance?.page ? String(q.provenance.page) : '',
    stem: q.stem,
    explanation: q.explanation ?? '',
    sourceType: (['OFFICIAL', 'AUTHORED', 'LICENSED', 'CONTRIBUTION'].includes(q.sourceType ?? '') ? q.sourceType : 'AUTHORED') as BankQuestionForm['sourceType'],
    sourceName: q.sourceName ?? '',
    sourceUrl: q.provenance?.sourceUrl ?? '',
    license: q.provenance?.license ?? '',
    answerStatus: q.answerStatus ?? 'UNVERIFIED',
    alternatives: altForm(q),
    answer: answerEditorFrom(type, q.answerData),
    parts: (q.parts ?? [])
      .filter((p) => p.status !== 'ARCHIVED')
      .map((p) => ({
        partLabel: p.partLabel ?? '',
        type: (p.type ?? 'DISCURSIVE') as PartForm['type'],
        stem: p.stem,
        explanation: p.explanation ?? '',
        alternatives: altForm(p),
        answer: answerEditorFrom(p.type ?? 'DISCURSIVE', p.answerData),
      })),
  };
}

/** noKey: sem marcar a correta (o aluno não sabe o gabarito). */
export function AlternativesEditor({
  value,
  onChange,
  noKey = false,
  questionId,
  onImage,
  uploading = false,
}: {
  value: AlternativeForm[];
  onChange: (v: AlternativeForm[]) => void;
  noKey?: boolean;
  /** Com o id, a alternativa em imagem ou com fórmula ganha prévia. */
  questionId?: string;
  /** Com isto, cada alternativa pode receber uma imagem (gráfico, figura, estrutura). */
  onImage?: (index: number, file: File) => void;
  uploading?: boolean;
}) {
  const set = (i: number, patch: Partial<AlternativeForm>) => onChange(value.map((a, k) => (k === i ? { ...a, ...patch } : patch.isCorrect ? { ...a, isCorrect: false } : a)));
  return (
    <div className="flex flex-col gap-2">
      {value.map((alt, i) => (
        <div key={i} className="rounded-xl border border-surface-line p-2">
          <div className="flex items-start gap-2">
            <label className="mt-2 flex items-center gap-1 text-xs font-bold">
              {noKey ? null : <input type="radio" checked={alt.isCorrect} onChange={() => set(i, { isCorrect: true })} aria-label={`Alternativa ${positionLetter(i + 1)} correta`} />}
              {positionLetter(i + 1)}
            </label>
            <textarea className={`${input} min-h-[42px]`} rows={1} value={alt.text} onChange={(e) => set(i, { text: e.target.value })} placeholder="Texto da alternativa" />
            {onImage ? (
              <label className={`mt-2 cursor-pointer text-graphite-400 hover:text-graphite ${uploading ? 'pointer-events-none opacity-50' : ''}`} title="Usar imagem nesta alternativa">
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">Imagem na alternativa {positionLetter(i + 1)}</span>
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" disabled={uploading} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onImage(i, f); }} />
              </label>
            ) : null}
            <button type="button" className="mt-2 text-graphite-400 hover:text-alert" onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label="Remover alternativa" disabled={value.length <= 2}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          {questionId && /!\[|\$/.test(alt.text) ? <div className="mt-1 rounded-lg bg-graphite/5 p-2"><AlternativeText questionId={questionId} text={alt.text} /></div> : null}
          {noKey ? null : <input className={`${input} mt-1 text-xs`} value={alt.explanation} onChange={(e) => set(i, { explanation: e.target.value })} placeholder="Por que está errada (opcional, aparece só depois da resposta)" />}
        </div>
      ))}
      {value.length < 6 ? (
        <Button type="button" size="sm" variant="ghost" onClick={() => onChange([...value, { text: '', isCorrect: false, explanation: '' }])}>
          <Plus className="h-4 w-4" />
          Alternativa
        </Button>
      ) : null}
    </div>
  );
}

/** noKey: só o texto das afirmações e proposições, sem V/F nem marcação. */
export function AnswerFields({ type, value, onChange, questionId, noKey = false }: { questionId?: string | null; type: QuestionType; value: AnswerEditor; onChange: (v: AnswerEditor) => void; noKey?: boolean }) {
  const set = (patch: Partial<AnswerEditor>) => onChange({ ...value, ...patch });
  switch (type) {
    case 'TRUE_FALSE':
      return (
        <div className="flex flex-col gap-2">
          {value.statements.map((s, i) => (
            <div key={i} className="flex items-start gap-2">
              <input className={`${input} w-14`} value={s.label} onChange={(e) => set({ statements: value.statements.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)) })} aria-label="Rótulo" />
              <textarea className={input} rows={1} value={s.text} onChange={(e) => set({ statements: value.statements.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) })} placeholder="Afirmação" />
              {noKey ? null : <select className={`${input} w-24`} value={s.correct ? 'V' : 'F'} onChange={(e) => set({ statements: value.statements.map((x, k) => (k === i ? { ...x, correct: e.target.value === 'V' } : x)) })} aria-label="Gabarito">
                <option value="V">V</option>
                <option value="F">F</option>
              </select>}
              <button type="button" className="mt-2 text-graphite-400 hover:text-alert" onClick={() => set({ statements: value.statements.filter((_, k) => k !== i) })} aria-label="Remover afirmação" disabled={value.statements.length <= 2}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <Button type="button" size="sm" variant="ghost" onClick={() => set({ statements: [...value.statements, { label: String(value.statements.length + 1), text: '', correct: true }] })}>
            <Plus className="h-4 w-4" />
            Afirmação
          </Button>
        </div>
      );
    case 'SUMMATION':
      return (
        <div className="flex flex-col gap-2">
          {value.propositions.map((p, i) => (
            <div key={i} className="flex items-start gap-2">
              <span className="mt-2 w-8 text-xs font-bold">{twoDigits(2 ** i)}</span>
              <textarea className={input} rows={1} value={p.text} onChange={(e) => set({ propositions: value.propositions.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) })} placeholder="Proposição" />
              {noKey ? null : <label className="mt-2 flex items-center gap-1 text-xs">
                <input type="checkbox" checked={p.correct} onChange={(e) => set({ propositions: value.propositions.map((x, k) => (k === i ? { ...x, correct: e.target.checked } : x)) })} />
                Correta
              </label>}
              <button type="button" className="mt-2 text-graphite-400 hover:text-alert" onClick={() => set({ propositions: value.propositions.filter((_, k) => k !== i) })} aria-label="Remover proposição" disabled={value.propositions.length <= 2}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <div className="flex items-center justify-between">
            {value.propositions.length < 7 ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => set({ propositions: [...value.propositions, { text: '', correct: false }] })}>
                <Plus className="h-4 w-4" />
                Proposição
              </Button>
            ) : <span />}
            <span className="text-sm">Soma correta: <strong>{twoDigits(editorSum(value))}</strong></span>
          </div>
        </div>
      );
    case 'NUMERIC':
      return (
        <div className="grid gap-2 sm:grid-cols-3">
          <label><span className={label}>Resposta</span><input className={input} inputMode="decimal" value={value.numericValue} onChange={(e) => set({ numericValue: e.target.value })} /></label>
          <label><span className={label}>Tolerância (±)</span><input className={input} inputMode="decimal" value={value.numericTolerance} onChange={(e) => set({ numericTolerance: e.target.value })} placeholder="0" /></label>
          <label><span className={label}>Unidade</span><input className={input} value={value.numericUnit} onChange={(e) => set({ numericUnit: e.target.value })} placeholder="m/s" /></label>
        </div>
      );
    case 'SHORT_TEXT':
      return (
        <label>
          <span className={label}>Respostas aceitas (uma por linha; acento e maiúsculas não contam)</span>
          <textarea className={input} rows={3} value={value.accepted} onChange={(e) => set({ accepted: e.target.value })} />
        </label>
      );
    case 'DISCURSIVE':
      return (
        <div className="flex flex-col gap-2">
          <label><span className={label}>Resposta esperada (o aluno compara e se avalia)</span><textarea className={input} rows={4} value={value.expected} onChange={(e) => set({ expected: e.target.value })} /></label>
          <label><span className={label}>Critérios de correção (opcional)</span><textarea className={input} rows={2} value={value.rubric} onChange={(e) => set({ rubric: e.target.value })} /></label>
          {/[$*|_]|!\[/.test(`${value.expected}${value.rubric}`) ? (
            <div className="rounded-xl border border-surface-line bg-white p-3 text-sm">
              <p className="text-xs font-semibold text-graphite-600">Como o aluno vê a resposta</p>
              <AnswerText questionId={questionId ?? ''} text={[value.expected, value.rubric].filter(Boolean).join('\n\n')} className="mt-1" />
            </div>
          ) : null}
        </div>
      );
    case 'ESSAY':
      return (
        <div className="flex flex-col gap-2">
          <label><span className={label}>Tema</span><input className={input} value={value.theme} onChange={(e) => set({ theme: e.target.value })} /></label>
          <label><span className={label}>Instruções</span><textarea className={input} rows={3} value={value.instructions} onChange={(e) => set({ instructions: e.target.value })} /></label>
        </div>
      );
    default:
      return null;
  }
}

interface Props {
  boards: BankBoard[];
  questionId: string | null;
  onSaved: (question: Question) => void;
  onClose: () => void;
}

/**
 * Editor do Banco Multibancas: qualquer formato, origem completa (edição,
 * caderno, número, página, documento, licença), subitens, imagens e o
 * histórico de mudanças. A questão nasce como rascunho.
 */
export function BankQuestionEditor({ boards, questionId, onSaved, onClose }: Props) {
  const [form, setForm] = useState<BankQuestionForm>(emptyForm);
  const [question, setQuestion] = useState<Question | null>(null);
  const [loading, setLoading] = useState(Boolean(questionId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [edition, setEdition] = useState<BankEdition | null>(null);
  const [revisions, setRevisions] = useState<BankRevision[] | null>(null);
  const [uploading, setUploading] = useState(false);
  const stemRef = useRef<HTMLTextAreaElement | null>(null);
  const token = getAccessToken() ?? '';

  const editions = useMemo(
    () => boards.flatMap((b) => b.series.flatMap((s) => s.editions.map((e) => ({ id: e.id, label: `${b.shortName} · ${e.name}` })))),
    [boards],
  );

  useEffect(() => {
    apiListSubjects(token).then(setSubjects).catch(() => setSubjects([]));
  }, [token]);

  useEffect(() => {
    if (!questionId) return;
    setLoading(true);
    apiGetQuestion(token, questionId, true)
      .then((q) => {
        setQuestion(q);
        setForm(formFrom(q));
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Não foi possível abrir a questão.'))
      .finally(() => setLoading(false));
  }, [questionId, token]);

  useEffect(() => {
    if (!form.examId) {
      setEdition(null);
      return;
    }
    apiExamBankEdition(token, form.examId).then(setEdition).catch(() => setEdition(null));
  }, [form.examId, token]);

  const set = (patch: Partial<BankQuestionForm>) => setForm((f) => ({ ...f, ...patch }));
  const phaseName = (phaseId: string | null) => edition?.applications.flatMap((a) => a.phases).find((p) => p.id === phaseId)?.name ?? null;

  async function save() {
    setError('');
    setNotice('');
    if (!form.subject.trim()) return setError('Informe a disciplina.');
    if (form.stem.trim().length < 5) return setError('Escreva o enunciado.');
    if (form.type === 'COMPOSITE' && !form.parts.length) return setError('Adicione ao menos um subitem.');
    setSaving(true);
    try {
      const saved = await apiExamBankSaveQuestion(token, bankPayloadFrom(form, answerDataFrom), question?.id);
      setQuestion(saved);
      setForm(formFrom(saved));
      setNotice(question ? 'Alterações salvas.' : 'Rascunho criado. Agora você pode anexar imagens e enviar para revisão.');
      setRevisions(null);
      onSaved(saved);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  }

  /**
   * Anexa a imagem e devolve o Markdown dela. alternative: índice da
   * alternativa que vira (ou ganha) a imagem; sem ele, a imagem entra no
   * enunciado onde está o cursor (ou no fim, se o campo não foi tocado).
   */
  async function upload(file: File, alternative?: number) {
    if (!question) return;
    setUploading(true);
    setError('');
    try {
      const where = alternative === undefined ? 'a imagem' : `a imagem da alternativa ${positionLetter(alternative + 1)}`;
      const alt = window.prompt(`Descreva ${where} (para leitores de tela e para a IA):`, '') ?? '';
      const asset = await apiExamBankAddAsset(token, question.id, { mimeType: file.type, dataBase64: await fileToBase64(file), alt: alt.slice(0, 300) });
      if (alternative !== undefined) {
        setForm((f) => ({ ...f, alternatives: f.alternatives.map((a, k) => (k === alternative ? { ...a, text: a.text.trim() ? `${a.text.trimEnd()}\n\n${asset.markdown}` : asset.markdown } : a)) }));
      } else {
        setForm((f) => ({ ...f, stem: insertAtCursor(f.stem, asset.markdown, stemRef.current) }));
      }
      const fresh = await apiGetQuestion(token, question.id, true);
      setQuestion(fresh);
      setNotice(alternative === undefined ? 'Imagem anexada no ponto do cursor. Salve para gravar.' : `Imagem anexada na alternativa ${positionLetter(alternative + 1)}. Salve para gravar.`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível anexar a imagem.');
    } finally {
      setUploading(false);
    }
  }

  async function removeAsset(assetId: string) {
    if (!question || !window.confirm('Remover esta imagem da questão?')) return;
    try {
      await apiExamBankRemoveAsset(token, question.id, assetId);
      const image = new RegExp(`!\\[[^\\]]*\\]\\(asset:${assetId}\\)\\n?`, 'g');
      setForm((f) => ({ ...f, stem: f.stem.replace(image, ''), alternatives: f.alternatives.map((a) => ({ ...a, text: a.text.replace(image, '').trim() })) }));
      setQuestion(await apiGetQuestion(token, question.id, true));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível remover a imagem.');
    }
  }

  async function loadHistory() {
    if (!question) return;
    try {
      setRevisions(await apiExamBankRevisions(token, question.id));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível carregar o histórico.');
    }
  }

  const updatePart = (i: number, patch: Partial<PartForm>) => set({ parts: form.parts.map((p, k) => (k === i ? { ...p, ...patch } : p)) });

  if (loading) return <p role="status" className="flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />Abrindo questão…</p>;

  return (
    <div className="rounded-2xl border border-surface-line bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{question ? 'Editar questão' : 'Nova questão'}</h2>
          {question?.status ? <p className="text-xs text-graphite-500">Situação: {question.status === 'PUBLISHED' ? 'publicada — as mudanças valem na hora para os alunos' : question.status.toLowerCase()}</p> : <p className="text-xs text-graphite-500">Nasce como rascunho e só chega aos alunos depois de aprovada.</p>}
        </div>
        <button type="button" onClick={onClose} className="text-graphite-400 hover:text-graphite" aria-label="Fechar editor"><X className="h-5 w-5" /></button>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-4">
        <label>
          <span className={label}>Formato</span>
          <select className={input} value={form.type} onChange={(e) => set({ type: e.target.value as QuestionType })} disabled={question?.status === 'PUBLISHED'}>
            {(Object.keys(TYPE_LABEL) as QuestionType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </label>
        <label>
          <span className={label}>Disciplina</span>
          <input className={input} list="bank-subjects" value={form.subject} onChange={(e) => set({ subject: e.target.value })} />
          <datalist id="bank-subjects">{subjects.map((s) => <option key={s.id} value={s.name} />)}</datalist>
        </label>
        <label><span className={label}>Assunto</span><input className={input} value={form.topic} onChange={(e) => set({ topic: e.target.value })} /></label>
        <label>
          <span className={label}>Dificuldade</span>
          <select className={input} value={form.difficulty} onChange={(e) => set({ difficulty: e.target.value as BankQuestionForm['difficulty'] })}>
            <option value="FACIL">Fácil</option>
            <option value="MEDIA">Média</option>
            <option value="DIFICIL">Difícil</option>
          </select>
        </label>
      </div>

      <fieldset className="mt-4 rounded-xl border border-surface-line p-3">
        <legend className="px-1 text-xs font-bold uppercase tracking-wide text-graphite-500">Origem</legend>
        <div className="grid gap-3 md:grid-cols-4">
          <label>
            <span className={label}>Natureza</span>
            <select className={input} value={form.sourceType} onChange={(e) => set({ sourceType: e.target.value as BankQuestionForm['sourceType'] })}>
              {ORIGIN_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className="md:col-span-2">
            <span className={label}>Edição (banca · exame · ano)</span>
            <select className={input} value={form.examId} onChange={(e) => set({ examId: e.target.value, paperId: '' })}>
              <option value="">Sem edição (autoral)</option>
              {editions.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
            </select>
          </label>
          <label>
            <span className={label}>Caderno</span>
            <select className={input} value={form.paperId} onChange={(e) => set({ paperId: e.target.value })} disabled={!edition?.papers.length}>
              <option value="">{edition?.papers.length ? 'Escolha' : 'Nenhum caderno'}</option>
              {edition?.papers.map((p) => <option key={p.id} value={p.id}>{paperLabel(p, phaseName(p.phaseId))}</option>)}
            </select>
          </label>
          <label><span className={label}>Número original</span><input className={input} inputMode="numeric" value={form.examNumber} onChange={(e) => set({ examNumber: e.target.value })} /></label>
          <label><span className={label}>Página</span><input className={input} inputMode="numeric" value={form.pageNumber} onChange={(e) => set({ pageNumber: e.target.value })} /></label>
          <label className="md:col-span-2"><span className={label}>Documento de origem (https)</span><input className={input} value={form.sourceUrl} onChange={(e) => set({ sourceUrl: e.target.value })} placeholder="https://…" /></label>
          <label className="md:col-span-2"><span className={label}>Fonte</span><input className={input} value={form.sourceName} onChange={(e) => set({ sourceName: e.target.value })} placeholder="Ex.: FUVEST" /></label>
          <label><span className={label}>Licença</span><input className={input} value={form.license} onChange={(e) => set({ license: e.target.value })} /></label>
          <label>
            <span className={label}>Gabarito</span>
            <select className={input} value={form.answerStatus} onChange={(e) => set({ answerStatus: e.target.value as QuestionAnswerStatus })}>
              {(Object.keys(ANSWER_STATUS_LABEL) as QuestionAnswerStatus[]).map((s) => <option key={s} value={s}>{ANSWER_STATUS_LABEL[s]}</option>)}
            </select>
          </label>
        </div>
      </fieldset>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <label>
          <span className={label}>Enunciado — Markdown: **negrito**, fórmulas $x^2$, tabelas | a | b | e imagens</span>
          <textarea ref={stemRef} className={`${input} font-mono`} rows={12} value={form.stem} onChange={(e) => set({ stem: e.target.value })} />
        </label>
        <div>
          <span className={label}>Como o aluno vê</span>
          <div className="min-h-[240px] rounded-xl border border-dashed border-surface-line p-3">
            {form.stem.trim() ? <QuestionStem questionId={question?.id ?? 'nova'} stem={form.stem} assets={question?.assets} alternatives={form.alternatives} /> : <p className="text-sm text-graphite-400">A prévia aparece aqui.</p>}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className={`inline-flex cursor-pointer items-center gap-2 rounded-full border border-surface-line px-3 py-1.5 text-xs font-semibold ${!question ? 'pointer-events-none opacity-50' : ''}`}>
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
          Imagem no enunciado
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" disabled={!question || uploading} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} />
        </label>
        {!question ? <span className="text-xs text-graphite-400">Salve o rascunho para anexar imagens.</span> : <span className="text-xs text-graphite-400">Entra onde está o cursor no enunciado. Para uma alternativa em imagem, use o ícone ao lado dela.</span>}
        {question?.assets?.map((a) => (
          <span key={a.id} className="inline-flex items-center gap-1 rounded-full bg-graphite/5 px-2 py-1 text-xs">
            {a.alt || 'imagem'}
            <button type="button" onClick={() => removeAsset(a.id)} aria-label="Remover imagem" className="text-graphite-400 hover:text-alert"><X className="h-3 w-3" /></button>
          </span>
        ))}
      </div>

      <div className="mt-4">
        <h3 className="text-sm font-bold">{form.type === 'MULTIPLE_CHOICE' ? 'Alternativas (marque a correta)' : form.type === 'COMPOSITE' ? 'Subitens' : 'Gabarito'}</h3>
        <div className="mt-2">
          {form.type === 'MULTIPLE_CHOICE' ? (
            <AlternativesEditor value={form.alternatives} onChange={(alternatives) => set({ alternatives })} questionId={question?.id} onImage={question ? (i, f) => void upload(f, i) : undefined} uploading={uploading} />
          ) : form.type === 'COMPOSITE' ? (
            <div className="flex flex-col gap-3">
              {form.parts.map((part, i) => (
                <div key={i} className="rounded-xl border border-surface-line p-3">
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="w-20"><span className={label}>Item</span><input className={input} value={part.partLabel} onChange={(e) => updatePart(i, { partLabel: e.target.value })} /></label>
                    <label className="flex-1">
                      <span className={label}>Formato</span>
                      <select className={input} value={part.type} onChange={(e) => updatePart(i, { type: e.target.value as PartForm['type'] })}>
                        {(Object.keys(TYPE_LABEL) as QuestionType[]).filter((t) => t !== 'COMPOSITE' && t !== 'ESSAY').map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
                      </select>
                    </label>
                    <Button type="button" size="sm" variant="ghost" onClick={() => set({ parts: form.parts.filter((_, k) => k !== i) })}><Trash2 className="h-4 w-4" />Remover</Button>
                  </div>
                  <label className="mt-2 block"><span className={label}>Enunciado do item</span><textarea className={input} rows={3} value={part.stem} onChange={(e) => updatePart(i, { stem: e.target.value })} /></label>
                  <div className="mt-2">
                    {part.type === 'MULTIPLE_CHOICE' ? (
                      <AlternativesEditor value={part.alternatives} onChange={(alternatives) => updatePart(i, { alternatives })} />
                    ) : (
                      <AnswerFields type={part.type} value={part.answer} onChange={(answer) => updatePart(i, { answer })} questionId={questionId} />
                    )}
                  </div>
                </div>
              ))}
              <Button type="button" size="sm" variant="outline" onClick={() => set({ parts: [...form.parts, { partLabel: nextPartLabel(form.parts), type: 'DISCURSIVE', stem: '', explanation: '', alternatives: emptyAlternatives(), answer: emptyAnswerEditor() }] })}>
                <Plus className="h-4 w-4" />
                Subitem
              </Button>
              <p className="text-xs text-graphite-500">Subitens removidos são arquivados: as respostas antigas dos alunos continuam no histórico.</p>
            </div>
          ) : (
            <AnswerFields type={form.type} value={form.answer} onChange={(answer) => set({ answer })} questionId={questionId} />
          )}
        </div>
      </div>

      <label className="mt-4 block">
        <span className={label}>Gabarito comentado (aparece depois da resposta)</span>
        <textarea className={input} rows={3} value={form.explanation} onChange={(e) => set({ explanation: e.target.value })} />
      </label>

      {error ? <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-alert"><AlertCircle className="mt-0.5 h-4 w-4" />{error}</p> : null}
      {notice ? <p role="status" className="mt-3 text-sm text-success">{notice}</p> : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        {question ? (
          <Button type="button" size="sm" variant="ghost" onClick={revisions ? () => setRevisions(null) : loadHistory}>
            <History className="h-4 w-4" />
            {revisions ? 'Ocultar histórico' : 'Histórico de mudanças'}
          </Button>
        ) : <span />}
        <Button type="button" onClick={save} disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {question ? 'Salvar alterações' : 'Criar rascunho'}
        </Button>
      </div>

      {revisions ? (
        <ol className="mt-3 flex flex-col gap-2 border-t border-surface-line pt-3 text-sm">
          {revisions.length === 0 ? <li className="text-graphite-500">Sem registros.</li> : null}
          {revisions.map((r) => (
            <li key={r.id}>
              <p><strong>{REVISION_LABEL[r.action]}</strong> · {new Date(r.createdAt).toLocaleString('pt-BR')} · {r.author?.name ?? 'sistema'}</p>
              {describeChanges(r.changes).map((line) => <p key={line} className="text-xs text-graphite-500">{line}</p>)}
              {r.note ? <p className="text-xs italic text-graphite-600">{r.note}</p> : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
