import { BadgeCheck, ExternalLink, FileText, ShieldAlert } from 'lucide-react';
import type { Question } from '@/lib/api';
import { ANSWER_STATUS_LABEL } from '@/lib/question-formats';

const ORIGIN_CLASS: Record<string, string> = {
  OFFICIAL: 'border-success/25 bg-success/10 text-success',
  AUTHORED: 'border-primary/30 bg-primary/10 text-primary-700',
  LICENSED: 'border-primary/30 bg-primary/10 text-primary-700',
  CONTRIBUTION: 'border-alert/25 bg-alert/10 text-alert',
  GENERATED: 'border-alert/25 bg-alert/10 text-alert',
  IMPORTED: 'border-surface-line bg-graphite/5 text-graphite-500',
};

/**
 * Origem da questão (docs/BANCO_MULTIBANCAS.md): banca, edição, fase,
 * caderno e número original, separando o oficial do autoral, do licenciado e
 * da contribuição não verificada.
 */
export function QuestionProvenance({ question }: { question: Question }) {
  const p = question.provenance;
  if (!p) return null;
  const where = [
    p.board?.shortName,
    p.edition?.name ?? (question.exam ? `${question.exam}${question.year ? ` ${question.year}` : ''}` : null),
    p.application && p.application !== 'Regular' ? p.application : null,
    p.phase,
    p.booklet,
    p.language,
    p.originalNumber ? `questão ${p.originalNumber}` : null,
  ].filter(Boolean);
  const answer = question.answerStatus;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
      <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold ${ORIGIN_CLASS[p.origin] ?? ORIGIN_CLASS.IMPORTED}`}>
        {p.origin === 'OFFICIAL' ? <BadgeCheck className="h-3.5 w-3.5" /> : p.origin === 'CONTRIBUTION' ? <ShieldAlert className="h-3.5 w-3.5" /> : null}
        {p.originLabel}
      </span>
      {where.length ? <span className="text-graphite-500">{where.join(' · ')}</span> : null}
      {p.style ? <span className="text-graphite-500" title="Questão nova criada pela LuminIA. Não é de prova real nem previsão.">{p.style}</span> : null}
      {p.declared ? <span className="text-graphite-500" title="Informação dada por quem enviou a questão; a LUMINA não verificou.">{p.declared}</span> : null}
      {question.typeLabel && question.type !== 'MULTIPLE_CHOICE' ? (
        <span className="rounded-full bg-graphite/5 px-2.5 py-0.5 font-medium text-graphite-600">{question.typeLabel}</span>
      ) : null}
      {answer && answer !== 'UNVERIFIED' ? (
        <span className={`rounded-full px-2.5 py-0.5 font-medium ${answer === 'DISPUTED' ? 'bg-alert/10 text-alert' : 'bg-graphite/5 text-graphite-600'}`}>{ANSWER_STATUS_LABEL[answer]}</span>
      ) : null}
      {p.sourceUrl?.startsWith('https://') ? (
        <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary-700 underline">
          <FileText className="h-3.5 w-3.5" />
          Documento de origem
          <ExternalLink className="h-3 w-3" />
        </a>
      ) : null}
      {p.license ? <span className="text-graphite-400">Licença: {p.license}</span> : null}
    </div>
  );
}
