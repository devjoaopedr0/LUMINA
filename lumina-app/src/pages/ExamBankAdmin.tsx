import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, ChevronDown, ChevronRight, Copy, FileUp, Loader2, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { BankQuestionEditor } from '@/components/exam-bank/BankQuestionEditor';
import { QuestionStem } from '@/components/question/QuestionStem';
import { Moderation } from '@/components/exam-bank/Moderation';
import { QuestionGenerator } from '@/components/exam-bank/QuestionGenerator';
import { RIGHTS_CONFIRM } from '@/lib/capture';
import {
  ApiError,
  apiExamBankAnswerKey,
  apiExamBankCatalog,
  apiExamBankCreate,
  apiExamBankDuplicates,
  apiExamBankEdition,
  apiExamBankImport,
  apiExamBankMerge,
  apiExamBankStatus,
  apiExamBankSummary,
  apiListQuestions,
  type PaginatedQuestions,
  type Question,
} from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { stemPreview } from "@/lib/question-text";
import { editionLabel } from '@/lib/edition-label';
import {
  paperLabel,
  parseAnswerKeyText,
  parseImportJson,
  type AnswerKeyReport,
  type BankBoard,
  type BankEdition,
  type BankSummary,
  type DuplicateGroup,
} from '@/lib/exam-bank';
import {
  ANSWER_STATUS_LABEL,
  STATUS_ACTION,
  STATUS_LABEL,
  STATUS_NEXT,
  TYPE_LABEL,
  type QuestionStatus,
  type QuestionType,
} from '@/lib/question-formats';

type Tab = 'painel' | 'catalogo' | 'questoes' | 'gerar' | 'contribuicoes' | 'duplicatas' | 'importar';

const TABS: { id: Tab; label: string }[] = [
  { id: 'painel', label: 'Painel' },
  { id: 'catalogo', label: 'Bancas e provas' },
  { id: 'questoes', label: 'Questões e revisão' },
  { id: 'gerar', label: 'Gerar com a LuminIA' },
  { id: 'contribuicoes', label: 'Contribuições e denúncias' },
  { id: 'duplicatas', label: 'Duplicatas' },
  { id: 'importar', label: 'Importar' },
];

const input = 'rounded-xl border border-surface-line bg-white px-3 py-2 text-sm';
const errorText = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

function Stat({ label, value }: { label: string; value: number | undefined }) {
  return (
    <Card className="bg-white">
      <p className="text-xs font-semibold uppercase tracking-wide text-graphite-500">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value ?? 0}</p>
    </Card>
  );
}

function Panel({ summary }: { summary: BankSummary | null }) {
  if (!summary) return <p role="status" className="text-sm text-graphite-500">Carregando…</p>;
  return (
    <div className="flex flex-col gap-6">
      <section>
        <h2 className="text-sm font-bold">Por situação</h2>
        <div className="mt-2 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {(Object.keys(STATUS_LABEL) as QuestionStatus[]).map((s) => <Stat key={s} label={STATUS_LABEL[s]} value={summary.byStatus[s]} />)}
        </div>
      </section>
      <section>
        <h2 className="text-sm font-bold">Por formato</h2>
        <div className="mt-2 grid gap-3 sm:grid-cols-4">
          {(Object.keys(TYPE_LABEL) as QuestionType[]).map((t) => <Stat key={t} label={TYPE_LABEL[t]} value={summary.byType[t]} />)}
        </div>
      </section>
      <section>
        <h2 className="text-sm font-bold">Gabarito</h2>
        <div className="mt-2 grid gap-3 sm:grid-cols-4">
          {(Object.keys(ANSWER_STATUS_LABEL) as (keyof typeof ANSWER_STATUS_LABEL)[]).map((a) => <Stat key={a} label={ANSWER_STATUS_LABEL[a]} value={summary.byAnswerStatus[a]} />)}
        </div>
      </section>
      <section>
        <h2 className="text-sm font-bold">Origem</h2>
        <ul className="mt-2 flex flex-wrap gap-2 text-sm">
          {Object.entries(summary.bySourceType).map(([k, v]) => <li key={k} className="rounded-full bg-white px-3 py-1">{k}: <strong>{v}</strong></li>)}
        </ul>
      </section>
    </div>
  );
}

/** Formulário curto de uma linha. */
function InlineForm({ fields, onSubmit, submitLabel }: { fields: { name: string; placeholder: string; type?: string; required?: boolean; options?: { value: string; label: string }[] }[]; onSubmit: (values: Record<string, string>) => Promise<void>; submitLabel: string }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit(values);
      setValues({});
    } catch (err) {
      setError(errorText(err, 'Não foi possível salvar.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      {fields.map((f) =>
        f.options ? (
          <select key={f.name} className={input} required={f.required} value={values[f.name] ?? ''} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} aria-label={f.placeholder}>
            <option value="">{f.placeholder}</option>
            {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ) : (
          <input key={f.name} className={input} type={f.type ?? 'text'} required={f.required} placeholder={f.placeholder} value={values[f.name] ?? ''} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} aria-label={f.placeholder} />
        ),
      )}
      <Button type="submit" size="sm" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{submitLabel}</Button>
      {error ? <span role="alert" className="text-xs text-alert">{error}</span> : null}
    </form>
  );
}

function EditionPanel({ id, onChanged }: { id: string; onChanged: () => void }) {
  const token = getAccessToken() ?? '';
  const [edition, setEdition] = useState<BankEdition | null>(null);
  const [error, setError] = useState('');
  const [keyPaper, setKeyPaper] = useState<string | null>(null);
  const [keyText, setKeyText] = useState('');
  const [report, setReport] = useState<AnswerKeyReport | null>(null);
  const load = useCallback(() => {
    apiExamBankEdition(token, id).then(setEdition).catch((e) => setError(errorText(e, 'Não foi possível abrir a edição.')));
  }, [id, token]);
  useEffect(load, [load]);

  async function sendKey() {
    if (!keyPaper) return;
    const parsed = parseAnswerKeyText(keyText);
    if (parsed.invalid.length) return setError(`Não entendi: ${parsed.invalid.slice(0, 5).join(', ')}`);
    try {
      setError('');
      setReport(await apiExamBankAnswerKey(token, keyPaper, parsed.answers));
      load();
    } catch (e) {
      setError(errorText(e, 'Não foi possível salvar o gabarito.'));
    }
  }

  if (!edition) return error ? <p role="alert" className="text-sm text-alert">{error}</p> : <p role="status" className="text-sm text-graphite-500">Carregando edição…</p>;
  const phases = edition.applications.flatMap((a) => a.phases.map((p) => ({ ...p, application: a.name })));
  const phaseName = (phaseId: string | null) => phases.find((p) => p.id === phaseId)?.name ?? null;
  return (
    <div className="mt-3 flex flex-col gap-4 rounded-xl border border-surface-line bg-surface-card p-4">
      <p className="text-sm">
        <strong>{editionLabel(edition)}</strong> · {edition.questionCount} questões ·{' '}
        {(Object.entries(edition.statusCounts) as [QuestionStatus, number][]).map(([s, n]) => `${STATUS_LABEL[s]}: ${n}`).join(' · ') || 'nenhuma ainda'}
      </p>

      <div>
        <h4 className="text-xs font-bold uppercase tracking-wide text-graphite-500">Aplicações e fases</h4>
        <ul className="mt-1 text-sm">
          {edition.applications.map((a) => (
            <li key={a.id}>{a.name}: {a.phases.map((p) => p.name).join(', ') || 'sem fases'}</li>
          ))}
        </ul>
        <div className="mt-2 flex flex-col gap-2">
          <InlineForm submitLabel="Aplicação" fields={[{ name: 'name', placeholder: 'Regular, Reaplicação, PPL…', required: true }]} onSubmit={async (v) => { await apiExamBankCreate(token, 'applications', { examId: edition.id, name: v.name }); load(); }} />
          {edition.applications.length ? (
            <InlineForm
              submitLabel="Fase"
              fields={[
                { name: 'applicationId', placeholder: 'Aplicação', required: true, options: edition.applications.map((a) => ({ value: a.id, label: a.name })) },
                { name: 'name', placeholder: '1ª fase, 2º dia…', required: true },
                { name: 'date', placeholder: 'Data', type: 'date' },
              ]}
              onSubmit={async (v) => { await apiExamBankCreate(token, 'phases', { applicationId: v.applicationId, name: v.name, date: v.date || undefined }); load(); }}
            />
          ) : null}
        </div>
      </div>

      <div>
        <h4 className="text-xs font-bold uppercase tracking-wide text-graphite-500">Provas e cadernos</h4>
        <ul className="mt-1 flex flex-col gap-1 text-sm">
          {edition.papers.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2">
              <span>{paperLabel(p, phaseName(p.phaseId))}</span>
              <span className="text-xs text-graphite-500">{p.questionCount} questões · {p.hasAnswerKey ? 'com gabarito' : 'sem gabarito'}</span>
              <button type="button" className="text-xs font-semibold text-primary-700 underline" onClick={() => { setKeyPaper(p.id); setReport(null); }}>Gabarito oficial</button>
              <Link to={`/app/banco-multibancas/provas/${p.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 underline"><FileUp className="h-3 w-3" />Importar PDF</Link>
            </li>
          ))}
        </ul>
        <div className="mt-2">
          <InlineForm
            submitLabel="Caderno"
            fields={[
              { name: 'phaseId', placeholder: 'Fase (opcional)', options: phases.map((p) => ({ value: p.id, label: `${p.application} · ${p.name}` })) },
              { name: 'bookletName', placeholder: 'Nome (Prova V, Conhecimentos Gerais)' },
              { name: 'bookletColor', placeholder: 'Cor' },
              { name: 'language', placeholder: 'Língua' },
              { name: 'pdfUrl', placeholder: 'PDF oficial (https)' },
            ]}
            onSubmit={async (v) => {
              await apiExamBankCreate(token, 'papers', { examId: edition.id, phaseId: v.phaseId || undefined, bookletName: v.bookletName || undefined, bookletColor: v.bookletColor || undefined, language: v.language || undefined, pdfUrl: v.pdfUrl || undefined });
              load();
              onChanged();
            }}
          />
        </div>
      </div>

      {keyPaper ? (
        <div className="rounded-xl border border-primary/30 bg-white p-3">
          <p className="text-sm font-semibold">Gabarito oficial do caderno</p>
          <p className="text-xs text-graphite-500">Uma por linha (“1 C”, “2-A”, “3 X” para anulada) ou a sequência de letras a partir da questão 1. O gabarito é conferido com as questões ligadas ao caderno: nada é trocado sozinho; divergências ficam como “contestado”.</p>
          <textarea className={`${input} mt-2 w-full font-mono`} rows={5} value={keyText} onChange={(e) => setKeyText(e.target.value)} />
          <div className="mt-2 flex gap-2">
            <Button type="button" size="sm" onClick={sendKey}><Check className="h-4 w-4" />Conferir e salvar</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setKeyPaper(null)}>Fechar</Button>
          </div>
          {report ? (
            <ul className="mt-2 text-xs">
              <li>Salvas: {report.saved}</li>
              <li className="text-success">Conferidas: {report.confirmed.join(', ') || '—'}</li>
              <li className="text-alert">Divergentes (revisar): {report.disputed.join(', ') || '—'}</li>
              <li>Anuladas: {report.annulled.join(', ') || '—'}</li>
              <li className="text-graphite-500">Sem questão cadastrada: {report.withoutQuestion.join(', ') || '—'}</li>
            </ul>
          ) : null}
        </div>
      ) : null}
      {error ? <p role="alert" className="text-sm text-alert">{error}</p> : null}
    </div>
  );
}

function Catalog({ boards, reload }: { boards: BankBoard[]; reload: () => void }) {
  const token = getAccessToken() ?? '';
  const [openEdition, setOpenEdition] = useState<string | null>(null);
  const seriesOptions = boards.flatMap((b) => b.series.map((s) => ({ value: s.id, label: `${b.shortName} · ${s.name}` })));
  return (
    <div className="flex flex-col gap-4">
      <Card className="bg-white">
        <h2 className="text-sm font-bold">Cadastrar</h2>
        <div className="mt-2 flex flex-col gap-3">
          <InlineForm submitLabel="Banca" fields={[{ name: 'slug', placeholder: 'identificador (ex.: vunesp)', required: true }, { name: 'shortName', placeholder: 'Sigla', required: true }, { name: 'name', placeholder: 'Nome completo', required: true }, { name: 'website', placeholder: 'Site' }]} onSubmit={async (v) => { await apiExamBankCreate(token, 'boards', { slug: v.slug, shortName: v.shortName, name: v.name, website: v.website || undefined }); reload(); }} />
          <InlineForm submitLabel="Exame" fields={[{ name: 'boardId', placeholder: 'Banca', required: true, options: boards.map((b) => ({ value: b.id, label: b.shortName })) }, { name: 'slug', placeholder: 'identificador (ex.: unesp)', required: true }, { name: 'name', placeholder: 'Nome (Vestibular UNESP)', required: true }, { name: 'examName', placeholder: 'Nome curto (UNESP)', required: true }]} onSubmit={async (v) => { await apiExamBankCreate(token, 'series', { boardId: v.boardId, slug: v.slug, name: v.name, examName: v.examName }); reload(); }} />
          <InlineForm submitLabel="Edição" fields={[{ name: 'seriesId', placeholder: 'Exame', required: true, options: seriesOptions }, { name: 'year', placeholder: 'Ano', type: 'number', required: true }, { name: 'name', placeholder: 'Nome (padrão: o do exame; o ano vai no campo Ano)' }]} onSubmit={async (v) => { await apiExamBankCreate(token, 'editions', { seriesId: v.seriesId, year: Number(v.year), name: v.name || undefined }); reload(); }} />
        </div>
      </Card>

      {boards.map((b) => (
        <Card key={b.id} className="bg-white">
          <h3 className="font-bold">{b.shortName} <span className="text-sm font-normal text-graphite-500">· {b.name}</span></h3>
          {b.series.map((s) => (
            <div key={s.id} className="mt-2">
              <p className="text-sm font-semibold">{s.name}</p>
              <ul className="mt-1 flex flex-col gap-1">
                {s.editions.length === 0 ? <li className="text-xs text-graphite-400">Nenhuma edição ainda.</li> : null}
                {s.editions.map((e) => (
                  <li key={e.id}>
                    <button type="button" className="inline-flex items-center gap-1 text-sm hover:text-primary-700" onClick={() => setOpenEdition(openEdition === e.id ? null : e.id)} aria-expanded={openEdition === e.id}>
                      {openEdition === e.id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      {editionLabel(e)} <span className="text-xs text-graphite-500">({e.publishedQuestions} publicadas)</span>
                    </button>
                    {openEdition === e.id ? <EditionPanel id={e.id} onChanged={reload} /> : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </Card>
      ))}
    </div>
  );
}

function Questions({ boards, onChanged }: { boards: BankBoard[]; onChanged: () => void }) {
  const token = getAccessToken() ?? '';
  const [status, setStatus] = useState<QuestionStatus>('IN_REVIEW');
  const [type, setType] = useState<QuestionType | ''>('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PaginatedQuestions | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<string | null | 'new'>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    setData(null);
    apiListQuestions(token, { status, type: type || undefined, page, limit: 20, sort: 'newest' })
      .then(setData)
      .catch((e) => setError(errorText(e, 'Não foi possível listar as questões.')));
  }, [token, status, type, page]);
  useEffect(load, [load]);

  async function move(question: Question, next: QuestionStatus) {
    let note: string | undefined;
    const contribution = question.sourceType === 'CONTRIBUTION';
    let rightsChecked = false;
    if (next === 'REJECTED') {
      note = window.prompt('Por que a questão foi rejeitada?') ?? undefined;
      if (!note?.trim()) return;
    } else if (contribution && next === 'DRAFT') {
      note = window.prompt('O que o estudante precisa corrigir?') ?? undefined;
      if (!note?.trim()) return;
    } else if (next === 'PUBLISHED') {
      if (contribution) {
        rightsChecked = window.confirm(RIGHTS_CONFIRM);
        if (!rightsChecked) return;
      }
      note = window.prompt('Observação da revisão (opcional):') ?? undefined;
    }
    setBusy(question.id);
    setError('');
    try {
      await apiExamBankStatus(token, question.id, next, note, rightsChecked);
      load();
      onChanged();
    } catch (e) {
      setError(errorText(e, 'Não foi possível mudar a situação.'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {editing ? (
        <BankQuestionEditor boards={boards} questionId={editing === 'new' ? null : editing} onClose={() => { setEditing(null); load(); }} onSaved={(q) => { if (editing === 'new') setEditing(q.id); onChanged(); }} />
      ) : (
        <Button type="button" className="self-start" onClick={() => setEditing('new')}><Plus className="h-4 w-4" />Nova questão</Button>
      )}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Situação">
        {(Object.keys(STATUS_LABEL) as QuestionStatus[]).map((s) => (
          <button key={s} type="button" aria-pressed={status === s} onClick={() => { setStatus(s); setPage(1); }} className={`rounded-full px-3 py-1 text-sm font-semibold ${status === s ? 'bg-graphite text-white' : 'bg-white text-graphite-600 hover:bg-surface-line'}`}>
            {STATUS_LABEL[s]}
          </button>
        ))}
        <select className={input} value={type} onChange={(e) => { setType(e.target.value as QuestionType | ''); setPage(1); }} aria-label="Formato">
          <option value="">Todos os formatos</option>
          {(Object.keys(TYPE_LABEL) as QuestionType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
        </select>
      </div>

      {error ? <p role="alert" className="text-sm text-alert">{error}</p> : null}
      {!data ? <p role="status" className="flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />Carregando…</p> : null}
      {data && data.items.length === 0 ? <p className="text-sm text-graphite-500">Nenhuma questão nesta situação.</p> : null}

      {data?.items.map((q) => (
        <Card key={q.id} className="bg-white">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-graphite/5 px-2 py-0.5 font-semibold">{q.typeLabel ?? 'Múltipla escolha'}</span>
            <span className="rounded-full bg-graphite/5 px-2 py-0.5">{q.subject}{q.topic ? ` · ${q.topic}` : ''}</span>
            {q.provenance ? <span className="text-graphite-500">{q.provenance.originLabel}{q.provenance.edition ? ` · ${editionLabel(q.provenance.edition)}` : ''}{q.provenance.originalNumber ? ` · nº ${q.provenance.originalNumber}` : ''}</span> : null}
            {q.answerStatus ? <span className={q.answerStatus === 'DISPUTED' ? 'text-alert' : 'text-graphite-500'}>{ANSWER_STATUS_LABEL[q.answerStatus]}</span> : null}
          </div>
          <div className="mt-2 max-h-40 overflow-hidden">
            <QuestionStem questionId={q.id} stem={q.stem} assets={q.assets} alternatives={q.alternatives} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing(q.id)}>Editar</Button>
            {STATUS_NEXT[q.status ?? 'PUBLISHED'].map((next) => (
              <Button key={next} type="button" size="sm" variant={next === 'PUBLISHED' ? 'primary' : 'ghost'} disabled={busy === q.id} onClick={() => move(q, next)}>
                {STATUS_ACTION[next]}
              </Button>
            ))}
          </div>
        </Card>
      ))}

      {data && data.totalPages > 1 ? (
        <div className="flex items-center gap-2 text-sm">
          <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Anterior</Button>
          <span>Página {page} de {data.totalPages}</span>
          <Button type="button" size="sm" variant="outline" disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>Próxima</Button>
        </div>
      ) : null}
    </div>
  );
}

function Duplicates({ onChanged }: { onChanged: () => void }) {
  const token = getAccessToken() ?? '';
  const [groups, setGroups] = useState<DuplicateGroup[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    apiExamBankDuplicates(token).then(setGroups).catch((e) => setError(errorText(e, 'Não foi possível buscar duplicatas.')));
  }, [token]);
  useEffect(load, [load]);

  async function keep(group: DuplicateGroup, keepId: string) {
    const others = group.questions.filter((q) => q.id !== keepId);
    if (!window.confirm(`Manter esta e arquivar ${others.length} ${others.length === 1 ? 'cópia' : 'cópias'}? As respostas antigas continuam no histórico.`)) return;
    try {
      for (const other of others) await apiExamBankMerge(token, other.id, keepId);
      load();
      onChanged();
    } catch (e) {
      setError(errorText(e, 'Não foi possível mesclar.'));
    }
  }

  if (error) return <p role="alert" className="text-sm text-alert">{error}</p>;
  if (!groups) return <p role="status" className="text-sm text-graphite-500">Procurando…</p>;
  if (!groups.length) return <p className="text-sm text-graphite-500">Nenhuma duplicata encontrada.</p>;
  return (
    <div className="flex flex-col gap-4">
      {groups.map((g, i) => (
        <Card key={i} className="bg-white">
          <p className="text-xs font-semibold uppercase tracking-wide text-graphite-500"><Copy className="mr-1 inline h-3.5 w-3.5" />{g.reason === 'CONTENT' ? 'Mesmo conteúdo' : 'Mesma edição e número'}</p>
          <ul className="mt-2 flex flex-col gap-2">
            {g.questions.map((q) => (
              <li key={q.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-surface-line p-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-graphite-500">{q.exam} {q.year ?? ''}{q.examNumber ? ` · nº ${q.examNumber}` : ''} · {STATUS_LABEL[q.status]} · {q._count.attempts} respostas · {new Date(q.createdAt).toLocaleDateString('pt-BR')}</p>
                  <p className="line-clamp-2">{stemPreview(q.stem)}</p>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={() => keep(g, q.id)}>Manter esta</Button>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

const IMPORT_EXAMPLE = `[
  {
    "type": "TRUE_FALSE",
    "subject": "Física",
    "topic": "Óptica",
    "difficulty": "MEDIA",
    "sourceType": "AUTHORED",
    "stem": "Julgue as afirmações sobre reflexão.",
    "answerData": { "statements": [
      { "label": "I", "text": "O ângulo de incidência é igual ao de reflexão.", "correct": true },
      { "label": "II", "text": "Espelhos planos formam imagens reais.", "correct": false }
    ] }
  }
]`;

function Import({ onChanged }: { onChanged: () => void }) {
  const token = getAccessToken() ?? '';
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ created: number; errors: { index: number; message: string }[] } | null>(null);

  async function send() {
    const parsed = parseImportJson(text);
    if (!parsed.ok) return setError(parsed.message);
    setBusy(true);
    setError('');
    try {
      setResult(await apiExamBankImport(token, parsed.questions));
      onChanged();
    } catch (e) {
      setError(errorText(e, 'Não foi possível importar.'));
    } finally {
      setBusy(false);
    }
  }

  async function loadFile(file: File) {
    setText(await file.text());
  }

  return (
    <Card className="bg-white">
      <h2 className="text-sm font-bold">Importar lote em JSON</h2>
      <p className="mt-1 text-xs text-graphite-500">Cada questão entra como rascunho, com o mesmo formato do editor (type, subject, stem, alternatives ou answerData, examId, paperId, examNumber…). Erros voltam por posição e não param o lote. Para provas em PDF e foto, use a captura (próxima etapa).</p>
      <div className="mt-2 flex items-center gap-2">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-surface-line px-3 py-1.5 text-xs font-semibold">
          <FileUp className="h-4 w-4" />Abrir arquivo .json
          <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void loadFile(f); }} />
        </label>
        <button type="button" className="text-xs font-semibold text-primary-700 underline" onClick={() => setText(IMPORT_EXAMPLE)}>Ver exemplo</button>
      </div>
      <textarea className={`${input} mt-2 w-full font-mono`} rows={14} value={text} onChange={(e) => setText(e.target.value)} aria-label="Questões em JSON" />
      <Button type="button" className="mt-2" onClick={send} disabled={busy || !text.trim()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}Importar como rascunho</Button>
      {error ? <p role="alert" className="mt-2 text-sm text-alert">{error}</p> : null}
      {result ? (
        <div className="mt-3 text-sm">
          <p className="text-success">{result.created} {result.created === 1 ? 'questão criada' : 'questões criadas'} como rascunho.</p>
          {result.errors.map((e) => <p key={e.index} className="text-alert">Questão {e.index + 1}: {e.message}</p>)}
        </div>
      ) : null}
    </Card>
  );
}

/**
 * (Equipe do banco) Banco Multibancas: bancas, exames, edições, aplicações,
 * fases e cadernos; cadastro e revisão de questões de qualquer formato;
 * gabarito oficial; duplicatas; importação. docs/BANCO_MULTIBANCAS.md.
 */
export function ExamBankAdmin() {
  const token = getAccessToken() ?? '';
  const [tab, setTab] = useState<Tab>('painel');
  const [boards, setBoards] = useState<BankBoard[]>([]);
  const [summary, setSummary] = useState<BankSummary | null>(null);
  const [error, setError] = useState('');

  const reload = useCallback(() => {
    apiExamBankCatalog(token).then(setBoards).catch((e) => setError(errorText(e, 'Não foi possível carregar as bancas.')));
    apiExamBankSummary(token).then(setSummary).catch((e) => setError(errorText(e, 'Você não tem acesso ao banco de questões.')));
  }, [token]);
  useEffect(reload, [reload]);

  return (
    <main className="min-h-screen bg-surface-card px-5 py-8 text-graphite sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link to="/app" className="inline-flex items-center gap-1 text-sm font-semibold text-graphite-500 hover:text-graphite"><ArrowLeft className="h-4 w-4" />Voltar ao painel</Link>
        <h1 className="mt-4 text-2xl font-bold">Banco Multibancas</h1>
        <p className="mt-1 text-sm text-graphite-500">Questões de várias bancas, com origem, formato e gabarito conferidos antes de chegar aos alunos.</p>

        <nav className="mt-5 flex flex-wrap gap-2" aria-label="Seções">
          {TABS.map((t) => (
            <button key={t.id} type="button" aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)} className={`rounded-full px-3 py-1 text-sm font-semibold ${tab === t.id ? 'bg-primary text-graphite' : 'bg-white text-graphite-600 hover:bg-surface-line'}`}>
              {t.label}
            </button>
          ))}
        </nav>

        {error ? (
          <p role="alert" className="mt-4 flex items-center gap-2 text-sm text-alert"><X className="h-4 w-4" />{error}</p>
        ) : null}

        <div className="mt-5">
          {tab === 'painel' ? <Panel summary={summary} /> : null}
          {tab === 'catalogo' ? <Catalog boards={boards} reload={reload} /> : null}
          {tab === 'questoes' ? <Questions boards={boards} onChanged={reload} /> : null}
          {tab === 'gerar' ? <QuestionGenerator boards={boards} onChanged={reload} /> : null}
          {tab === 'contribuicoes' ? <Moderation onChanged={reload} /> : null}
          {tab === 'duplicatas' ? <Duplicates onChanged={reload} /> : null}
          {tab === 'importar' ? <Import onChanged={reload} /> : null}
        </div>
      </div>
    </main>
  );
}
