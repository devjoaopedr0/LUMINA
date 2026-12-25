import { useMemo, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { RichBlocks } from '@/components/RichMessage';
import { AlternativesEditor, AnswerFields } from '@/components/exam-bank/BankQuestionEditor';
import { AssetImage } from '@/components/question/QuestionStem';
import type { QuestionAsset } from '@/lib/api';
import type { CaptureForm } from '@/lib/capture';
import type { AlternativeForm, PartForm } from '@/lib/exam-bank';
import { nextPartLabel } from '@/lib/exam-bank';
import { emptyAnswerEditor, TYPE_LABEL, type QuestionType } from '@/lib/question-formats';
import { parseRichText } from '@/lib/rich-text';

const input = 'w-full rounded-xl border border-surface-line bg-white px-3 py-2 text-sm';
const label = 'mb-1 block text-xs font-semibold text-graphite-600';
const TYPES = (Object.keys(TYPE_LABEL) as QuestionType[]).filter((t) => t !== 'ESSAY');
const blankAlternatives = (n: number): AlternativeForm[] => Array.from({ length: n }, () => ({ text: '', isCorrect: false, explanation: '' }));

/** Prévia do enunciado: figuras já enviadas (asset:ID) ou ainda no aparelho (figura:N). */
function StemPreview({ stem, questionId, assets = [], localImages = {} }: { stem: string; questionId?: string; assets?: QuestionAsset[]; localImages?: Record<string, string> }) {
  const blocks = useMemo(() => parseRichText(stem, { lineBreaks: true }), [stem]);
  const byId = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  return (
    <div className="text-[15px] leading-relaxed text-graphite">
      <RichBlocks
        blocks={blocks}
        resolveImage={(src, alt) => {
          if (localImages[src]) return <img src={localImages[src]} alt={alt} className="max-h-[320px] max-w-full rounded-xl border border-surface-line object-contain" />;
          if (src.startsWith('asset:') && questionId) {
            const asset = byId.get(src.slice(6));
            return <AssetImage path={asset?.url ?? `/questions/${questionId}/assets/${src.slice(6)}`} alt={alt || asset?.alt || ''} className="max-h-[320px]" />;
          }
          return <span className="rounded bg-alert/10 px-1 text-xs text-alert">[imagem: {alt || src}]</span>;
        }}
      />
    </div>
  );
}

/**
 * Conferência da questão: tudo o que a LuminIA leu é editável. Nada vem
 * marcado como correto; o aluno informa o gabarito só se souber.
 */
export function CaptureQuestionForm({
  value,
  onChange,
  questionId,
  assets,
  localImages,
  figureTools,
  inferred = [],
}: {
  value: CaptureForm;
  onChange: (form: CaptureForm) => void;
  questionId?: string;
  assets?: QuestionAsset[];
  localImages?: Record<string, string>;
  /** Botão e painel de figuras (depende de a questão já estar salva ou não). */
  figureTools?: ReactNode;
  /** Campos que a LuminIA deduziu (não estavam escritos na foto). */
  inferred?: string[];
}) {
  const set = (patch: Partial<CaptureForm>) => onChange({ ...value, ...patch });
  const updatePart = (i: number, patch: Partial<PartForm>) => set({ parts: value.parts.map((p, k) => (k === i ? { ...p, ...patch } : p)) });
  const guess = (field: string) => (inferred.includes(field) ? <span className="ml-1 rounded-full bg-alert/10 px-1.5 text-[10px] font-semibold text-alert">sugerido pela LuminIA</span> : null);

  function changeType(type: QuestionType) {
    const patch: Partial<CaptureForm> = { type };
    if (type === 'MULTIPLE_CHOICE' && value.alternatives.length < 2) patch.alternatives = blankAlternatives(5);
    if (type === 'COMPOSITE' && !value.parts.length) patch.parts = [{ partLabel: 'a', type: 'DISCURSIVE', stem: '', explanation: '', alternatives: [], answer: emptyAnswerEditor() }];
    set(patch);
  }

  const noKey = !value.knowsAnswer;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className={label}>Formato{guess('tipo')}</span>
          <select className={input} value={value.type} onChange={(e) => changeType(e.target.value as QuestionType)}>
            {TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </label>
        <label>
          <span className={label}>Dificuldade{guess('dificuldade')}</span>
          <select className={input} value={value.difficulty} onChange={(e) => set({ difficulty: e.target.value as CaptureForm['difficulty'] })}>
            <option value="FACIL">Fácil</option>
            <option value="MEDIA">Média</option>
            <option value="DIFICIL">Difícil</option>
          </select>
        </label>
        <label>
          <span className={label}>Disciplina{guess('disciplina')}</span>
          <input className={input} value={value.subject} onChange={(e) => set({ subject: e.target.value })} maxLength={120} placeholder="Ex.: Física" />
        </label>
        <label>
          <span className={label}>Assunto{guess('assunto')}</span>
          <input className={input} value={value.topic} onChange={(e) => set({ topic: e.target.value })} maxLength={200} placeholder="Ex.: Cinemática · Movimento uniforme" />
        </label>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <label>
          <span className={label}>Enunciado (com textos de apoio). Fórmulas entre $…$, tabelas em | a | b |</span>
          <textarea className={`${input} font-mono`} rows={12} value={value.stem} onChange={(e) => set({ stem: e.target.value })} />
        </label>
        <div>
          <span className={label}>Como vai aparecer</span>
          <div className="min-h-[200px] rounded-xl border border-dashed border-surface-line p-3">
            {value.stem.trim() ? <StemPreview stem={value.stem} questionId={questionId} assets={assets} localImages={localImages} /> : <p className="text-sm text-graphite-400">A prévia aparece aqui.</p>}
          </div>
        </div>
      </div>
      {figureTools}

      <label className="flex items-start gap-2 rounded-xl bg-surface-card p-3 text-sm">
        <input type="checkbox" className="mt-1" checked={value.knowsAnswer} onChange={(e) => set({ knowsAnswer: e.target.checked })} />
        <span>
          <span className="font-semibold">Sei a resposta e quero marcar o gabarito</span>
          <span className="block text-xs text-graphite-500">A LuminIA não marca resposta. Sem gabarito, você ainda resolve a questão no quadro, mas sem correção automática.</span>
        </span>
      </label>

      <div>
        <h3 className="text-sm font-bold">
          {value.type === 'MULTIPLE_CHOICE' ? (noKey ? 'Alternativas' : 'Alternativas (marque a correta)') : value.type === 'COMPOSITE' ? 'Subitens' : value.type === 'TRUE_FALSE' ? 'Afirmações' : value.type === 'SUMMATION' ? 'Proposições' : 'Resposta'}
        </h3>
        <div className="mt-2">
          {value.type === 'MULTIPLE_CHOICE' ? (
            <AlternativesEditor value={value.alternatives} onChange={(alternatives) => set({ alternatives })} noKey={noKey} />
          ) : value.type === 'COMPOSITE' ? (
            <div className="flex flex-col gap-3">
              {value.parts.map((part, i) => (
                <div key={i} className="rounded-xl border border-surface-line p-3">
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="w-20"><span className={label}>Item</span><input className={input} value={part.partLabel} onChange={(e) => updatePart(i, { partLabel: e.target.value })} /></label>
                    <label className="flex-1">
                      <span className={label}>Formato</span>
                      <select className={input} value={part.type} onChange={(e) => updatePart(i, { type: e.target.value as PartForm['type'], ...(e.target.value === 'MULTIPLE_CHOICE' && part.alternatives.length < 2 ? { alternatives: blankAlternatives(4) } : {}) })}>
                        {TYPES.filter((t) => t !== 'COMPOSITE').map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
                      </select>
                    </label>
                    <Button type="button" size="sm" variant="ghost" onClick={() => set({ parts: value.parts.filter((_, k) => k !== i) })}><Trash2 className="h-4 w-4" />Remover</Button>
                  </div>
                  <label className="mt-2 block"><span className={label}>Enunciado do item</span><textarea className={input} rows={3} value={part.stem} onChange={(e) => updatePart(i, { stem: e.target.value })} /></label>
                  <div className="mt-2">
                    {part.type === 'MULTIPLE_CHOICE' ? (
                      <AlternativesEditor value={part.alternatives} onChange={(alternatives) => updatePart(i, { alternatives })} noKey={noKey} />
                    ) : part.type === 'TRUE_FALSE' || part.type === 'SUMMATION' || !noKey ? (
                      <AnswerFields type={part.type} value={part.answer} onChange={(answer) => updatePart(i, { answer })} noKey={noKey} />
                    ) : null}
                  </div>
                </div>
              ))}
              <Button type="button" size="sm" variant="outline" onClick={() => set({ parts: [...value.parts, { partLabel: nextPartLabel(value.parts), type: 'DISCURSIVE', stem: '', explanation: '', alternatives: [], answer: emptyAnswerEditor() }] })}>
                <Plus className="h-4 w-4" />Subitem
              </Button>
            </div>
          ) : value.type === 'TRUE_FALSE' || value.type === 'SUMMATION' || !noKey ? (
            <AnswerFields type={value.type} value={value.answer} onChange={(answer) => set({ answer })} noKey={noKey} />
          ) : (
            <p className="text-sm text-graphite-500">Marque “Sei a resposta” para informar o gabarito.</p>
          )}
        </div>
      </div>

      {value.knowsAnswer ? (
        <label>
          <span className={label}>Sua explicação da resposta (opcional)</span>
          <textarea className={input} rows={3} value={value.explanation} onChange={(e) => set({ explanation: e.target.value })} />
        </label>
      ) : null}
    </div>
  );
}
