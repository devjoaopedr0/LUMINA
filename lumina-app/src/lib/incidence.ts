/**
 * O que mais cai numa prova, cruzado com o que o aluno já domina
 * (docs/MAPA_DOMINIO.md). A contagem é das questões publicadas no nosso banco:
 * mostra o que já caiu, não promete o que vai cair.
 */
import type { TopicIncidence, TopicMasteryEntry } from './api';

export type IncidenceTopic = TopicIncidence['topics'][number];
export type IncidenceLevel = 'MUITO' | 'AS_VEZES' | 'POUCO';

export const INCIDENCE_LABEL: Record<IncidenceLevel, string> = { MUITO: 'Cai muito', AS_VEZES: 'Cai às vezes', POUCO: 'Cai pouco' };

/** Respostas mínimas para falar em dificuldade (o mesmo número do próximo passo do painel). */
const MIN_ATTEMPTS = 3;

export type RankedTopic = IncidenceTopic & {
  level: IncidenceLevel;
  /** Parte das questões da prova, de 0 a 1. */
  share: number;
  mastery: TopicMasteryEntry | null;
};

/**
 * "Cai muito" são os assuntos que, juntos, somam metade das questões; "às
 * vezes", os que completam 80%. Assuntos com a mesma quantidade ficam sempre no
 * mesmo grupo.
 */
export function rankIncidence(incidence: TopicIncidence, mastery: TopicMasteryEntry[]): RankedTopic[] {
  const byTopic = new Map(mastery.map((entry) => [entry.topicId, entry]));
  const total = incidence.topics.reduce((sum, topic) => sum + topic.questions, 0);
  let before = 0;
  let previous: { questions: number; level: IncidenceLevel } | null = null;
  return [...incidence.topics]
    .sort((a, b) => b.questions - a.questions)
    .map((topic) => {
      const level: IncidenceLevel =
        previous?.questions === topic.questions ? previous.level
        : before < total * 0.5 ? 'MUITO'
        : before < total * 0.8 ? 'AS_VEZES'
        : 'POUCO';
      previous = { questions: topic.questions, level };
      before += topic.questions;
      return { ...topic, level, share: total ? topic.questions / total : 0, mastery: byTopic.get(topic.topicId) ?? null };
    });
}

/**
 * Por onde começar: quanto o assunto cai vezes o quanto falta dominar. O que já
 * está dominado sai; o que nunca foi praticado conta como tudo por fazer.
 */
export function studyFirst(topics: RankedTopic[], limit = 5): RankedTopic[] {
  const gain = (topic: RankedTopic) => topic.questions * (1 - (topic.mastery?.masteryScore ?? 0) / 100);
  return topics
    .filter((topic) => topic.mastery?.status !== 'DOMINADO' && gain(topic) > 0)
    .sort((a, b) => gain(b) - gain(a) || b.questions - a.questions)
    .slice(0, limit);
}

export function studyReason(topic: RankedTopic): string {
  const { mastery } = topic;
  if (!mastery || mastery.attempts === 0) return 'Você ainda não respondeu questões deste assunto.';
  const hits = `Você acertou ${mastery.correctAttempts} de ${mastery.attempts}`;
  return mastery.attempts < MIN_ATTEMPTS ? `${hits}: ainda é pouco para saber seu nível.` : `${hits} neste assunto.`;
}

export function shareLabel(share: number): string {
  const percent = share * 100;
  return percent > 0 && percent < 0.1 ? 'menos de 0,1%' : `${percent.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
}

/** O banco já aberto no assunto e na prova. */
export const practiceLink = (topic: { subjectId: string; topicId: string }, exam?: string): string =>
  `/app/questoes?subjectId=${encodeURIComponent(topic.subjectId)}&topicId=${encodeURIComponent(topic.topicId)}${exam ? `&exam=${encodeURIComponent(exam)}` : ''}`;
