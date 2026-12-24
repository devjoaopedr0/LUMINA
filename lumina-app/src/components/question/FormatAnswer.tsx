import { useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, RotateCcw, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { AnswerText } from '@/components/question/QuestionStem';
import { ApiError, apiAnswerQuestionResponse, apiSelfAssessAttempt, type AttemptResult } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import {
  buildResponse,
  describeExpected,
  describeRubric,
  scoreSummary,
  SELF_ASSESSMENT,
  twoDigits,
  type QuestionFormat,
  type QuestionType,
  type ResponseDraft,
} from '@/lib/question-formats';

interface Props {
  questionId: string;
  type: QuestionType;
  format?: QuestionFormat | null;
  onAnswered?: (result: AttemptResult) => void;
  answerLabel?: string;
}

/**
 * Responder os formatos sem alternativas: V/F, somatório, numérica, resposta
 * curta e discursiva. A discursiva mostra a resposta esperada e pede a
 * autoavaliação; só então conta no desempenho.
 */
export function FormatAnswer({ questionId, type, format, onAnswered, answerLabel = 'Responder' }: Props) {
  const statements = format?.statements ?? [];
  const propositions = format?.propositions ?? [];
  const [draft, setDraft] = useState<ResponseDraft>({ answers: statements.map(() => null), selected: [], value: '', text: '' });
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = result !== null && !result.needsSelfAssessment;

  async function submit() {
    const built = buildResponse(type, format, draft);
    if (!built.ok) {
      setError(built.message);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const attempt = await apiAnswerQuestionResponse(getAccessToken() ?? '', questionId, built.response);
      setResult(attempt);
      onAnswered?.(attempt);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível registrar sua resposta. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  }

  async function selfAssess(score: number) {
    if (!result?.attemptId) return;
    setSubmitting(true);
    setError(null);
    try {
      const assessed = await apiSelfAssessAttempt(getAccessToken() ?? '', questionId, result.attemptId, score);
      setResult(assessed);
      onAnswered?.(assessed);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível salvar sua avaliação.');
    } finally {
      setSubmitting(false);
    }
  }

  function reset() {
    setDraft({ answers: statements.map(() => null), selected: [], value: '', text: '' });
    setResult(null);
    setError(null);
  }

  const expectedList = type === 'TRUE_FALSE' && Array.isArray(result?.expected) ? (result.expected as boolean[]) : null;
  const sum = (draft.selected ?? []).reduce((a, b) => a + b, 0);
  const locked = result !== null || submitting;

  return (
    <div className="mt-5">
      {type === 'TRUE_FALSE' && (
        <ol className="flex flex-col gap-2.5">
          {statements.map((statement, i) => {
            const mine = draft.answers?.[i] ?? null;
            const right = expectedList ? expectedList[i] === mine : null;
            return (
              <li key={i} className={`rounded-xl border p-3 ${right === null ? 'border-surface-line bg-white' : right ? 'border-success/40 bg-success/5' : 'border-alert/40 bg-alert/5'}`}>
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 shrink-0 text-xs font-bold text-graphite-500">{statement.label}</span>
                  <p className="flex-1 text-sm leading-relaxed">{statement.text}</p>
                  <div className="flex shrink-0 gap-1" role="group" aria-label={`Afirmação ${statement.label}`}>
                    {[true, false].map((value) => (
                      <button
                        key={String(value)}
                        type="button"
                        disabled={locked}
                        aria-pressed={mine === value}
                        onClick={() => setDraft((d) => ({ ...d, answers: (d.answers ?? []).map((a, k) => (k === i ? value : a)) }))}
                        className={`h-8 w-8 rounded-full border text-xs font-bold transition-colors disabled:cursor-default ${mine === value ? 'border-primary bg-primary text-graphite' : 'border-surface-line bg-white text-graphite-600 hover:border-graphite/30'}`}
                      >
                        {value ? 'V' : 'F'}
                      </button>
                    ))}
                  </div>
                </div>
                {expectedList && right === false ? <p className="mt-1 pl-7 text-xs font-semibold text-alert">Correto: {expectedList[i] ? 'Verdadeira' : 'Falsa'}</p> : null}
              </li>
            );
          })}
        </ol>
      )}

      {type === 'SUMMATION' && (
        <div>
          <ul className="flex flex-col gap-2.5">
            {propositions.map((p) => {
              const checked = draft.selected?.includes(p.value) ?? false;
              return (
                <li key={p.value}>
                  <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${checked ? 'border-primary bg-primary/10' : 'border-surface-line bg-white'} ${locked ? 'cursor-default' : ''}`}>
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={checked}
                      disabled={locked}
                      onChange={() => setDraft((d) => ({ ...d, selected: checked ? (d.selected ?? []).filter((v) => v !== p.value) : [...(d.selected ?? []), p.value] }))}
                    />
                    <span className="shrink-0 text-xs font-bold text-graphite-500">{twoDigits(p.value)}</span>
                    <span className="text-sm leading-relaxed">{p.text}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-sm text-graphite-600">Sua soma: <strong>{twoDigits(sum)}</strong></p>
        </div>
      )}

      {type === 'NUMERIC' && (
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">Resposta</span>
          <input
            inputMode="decimal"
            value={draft.value ?? ''}
            disabled={locked}
            onChange={(e) => setDraft((d) => ({ ...d, value: e.target.value }))}
            className="w-40 rounded-xl border border-surface-line px-3 py-2"
            placeholder="Ex.: 2,5"
          />
          {format?.unit ? <span className="text-graphite-500">{format.unit}</span> : null}
        </label>
      )}

      {(type === 'SHORT_TEXT' || type === 'DISCURSIVE') && (
        <textarea
          value={draft.text ?? ''}
          disabled={locked}
          onChange={(e) => setDraft((d) => ({ ...d, text: e.target.value }))}
          rows={type === 'SHORT_TEXT' ? 2 : 7}
          maxLength={type === 'SHORT_TEXT' ? 500 : 20000}
          className="w-full rounded-xl border border-surface-line p-3 text-sm leading-relaxed"
          placeholder={type === 'SHORT_TEXT' ? 'Sua resposta' : 'Escreva sua resolução'}
          aria-label="Sua resposta"
        />
      )}

      {error && (
        <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-alert/20 bg-alert/5 p-3 text-sm text-alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className={`mt-4 rounded-xl border p-3 text-sm ${result.needsSelfAssessment ? 'border-primary/25 bg-primary/5' : result.isCorrect ? 'border-success/25 bg-success/5' : 'border-alert/25 bg-alert/5'}`}>
          <p className="flex items-start gap-2 font-semibold">
            {result.needsSelfAssessment ? null : result.isCorrect ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-alert" />}
            {scoreSummary(type, result.score, format)}
          </p>
          {type !== 'TRUE_FALSE' && describeExpected(type, result.expected, format) ? (
            <div className="mt-2">
              <p className="text-xs font-semibold text-graphite-600">{type === 'DISCURSIVE' ? 'Resposta esperada' : 'Resposta correta'}</p>
              {type === 'DISCURSIVE' ? (
                <AnswerText questionId={questionId} text={describeExpected(type, result.expected, format)} className="mt-1 text-graphite" />
              ) : (
                <p className="mt-1 whitespace-pre-line leading-relaxed text-graphite">{describeExpected(type, result.expected, format)}</p>
              )}
            </div>
          ) : null}
          {type === 'DISCURSIVE' && describeRubric(result.expected) ? (
            <div className="mt-3 border-t border-surface-line pt-3">
              <p className="text-xs font-semibold text-graphite-600">Critérios de correção</p>
              <AnswerText questionId={questionId} text={describeRubric(result.expected)} className="mt-1 text-graphite" />
            </div>
          ) : null}
          {result.needsSelfAssessment ? (
            <div className="mt-3">
              <p className="text-xs text-graphite-600">Como foi a sua resposta comparada com a esperada?</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {SELF_ASSESSMENT.map((option) => (
                  <Button key={option.score} type="button" size="sm" variant={option.score === 1 ? 'primary' : 'outline'} disabled={submitting} onClick={() => selfAssess(option.score)}>
                    {option.label}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}

      <div className="mt-4 flex justify-end">
        {done ? (
          <Button type="button" variant="outline" size="sm" onClick={reset}>
            <RotateCcw className="h-4 w-4" />
            Responder novamente
          </Button>
        ) : result ? null : (
          <Button type="button" size="sm" onClick={submit} disabled={submitting}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            {answerLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
