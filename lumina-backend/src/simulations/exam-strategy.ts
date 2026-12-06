/**
 * Estratégia de prova (item 36): a partir do tempo gasto em cada questão de
 * um simulado, mostra onde o aluno perde tempo e pontos e sugere a ordem de
 * resolução. Regras simples e explicáveis; nada de IA.
 *
 * O tempo de cada questão é medido no app enquanto o enunciado está na tela
 * (com a aba ativa). É uma estimativa: serve para comparar, não para cronometrar.
 */

export interface TimedItem {
  position: number;
  subject: string;
  area: string | null;
  correct: boolean;
  /** 0 = em branco. */
  answered: boolean;
  /** Segundos com o enunciado na tela; null = sem medida. */
  timeSeconds: number | null;
}

export interface SubjectPace {
  name: string;
  questions: number;
  correct: number;
  seconds: number;
  secondsPerQuestion: number;
  /** Acertos por hora de prova nesta matéria: quanto rende cada minuto ali. */
  correctPerHour: number;
}

export interface ExamStrategy {
  timedQuestions: number;
  totalSeconds: number;
  secondsPerQuestion: number;
  /** Ritmo de referência: ENEM ≈ 3 min por questão; nos outros, a duração dividida pelas questões. */
  targetSecondsPerQuestion: number;
  /** Matérias (ou áreas no ENEM) em ordem de rendimento: as primeiras dão mais acertos por minuto. */
  order: SubjectPace[];
  /** Erros em que passou muito do ritmo: o tempo que poderia ir para outras. */
  slowMisses: { positions: number[]; seconds: number };
  /** Erros respondidos depressa demais: chute ou leitura apressada. */
  rushedMisses: { positions: number[] };
  /** Acerto na primeira e na segunda metade da prova (cansaço). */
  halves: { first: number | null; second: number | null };
  tips: string[];
}

export const STRATEGY_RULES = {
  enemSecondsPerQuestion: 180,
  defaultSecondsPerQuestion: 180,
  /** Mínimo de questões com tempo para a análise valer. */
  minTimedQuestions: 5,
  /** Fração mínima das questões com tempo medido. */
  minTimedShare: 0.5,
  /** "Demorou demais": acima de 1,5× o ritmo. */
  slowFactor: 1.5,
  /** "Rápido demais": menos que isto, em segundos. */
  rushedSeconds: 30,
  /** Queda de acerto (pontos percentuais) entre as metades que indica cansaço. */
  fatigueDrop: 15,
  /** Mínimo de questões em cada metade para comparar. */
  minPerHalf: 5,
} as const;

const pct = (correct: number, total: number) => (total ? Math.round((100 * correct) / total) : null);

function minutes(seconds: number): string {
  const m = Math.round(seconds / 60);
  return m <= 1 ? '1 minuto' : `${m} minutos`;
}

export function examStrategy(
  items: TimedItem[],
  options: { enem: boolean; durationMinutes?: number | null },
): ExamStrategy | null {
  const timed = items.filter((i) => typeof i.timeSeconds === 'number' && i.timeSeconds > 0) as (TimedItem & { timeSeconds: number })[];
  if (timed.length < STRATEGY_RULES.minTimedQuestions || timed.length < items.length * STRATEGY_RULES.minTimedShare) return null;

  const target = options.enem
    ? STRATEGY_RULES.enemSecondsPerQuestion
    : options.durationMinutes && items.length
      ? Math.round((options.durationMinutes * 60) / items.length)
      : STRATEGY_RULES.defaultSecondsPerQuestion;
  const totalSeconds = timed.reduce((sum, i) => sum + i.timeSeconds, 0);

  // Ritmo por matéria (no ENEM, por área: é a escolha de ordem que o aluno faz).
  const groups = new Map<string, { questions: number; correct: number; seconds: number }>();
  for (const item of timed) {
    const name = (options.enem && item.area) || item.subject || 'Outras';
    const group = groups.get(name) ?? { questions: 0, correct: 0, seconds: 0 };
    group.questions += 1;
    group.correct += item.correct ? 1 : 0;
    group.seconds += item.timeSeconds;
    groups.set(name, group);
  }
  const order: SubjectPace[] = [...groups.entries()]
    .map(([name, g]) => ({
      name,
      questions: g.questions,
      correct: g.correct,
      seconds: g.seconds,
      secondsPerQuestion: Math.round(g.seconds / g.questions),
      correctPerHour: Math.round((g.correct / Math.max(g.seconds, 1)) * 3600 * 10) / 10,
    }))
    .sort((a, b) => b.correctPerHour - a.correctPerHour || a.secondsPerQuestion - b.secondsPerQuestion || a.name.localeCompare(b.name));

  const slow = timed.filter((i) => !i.correct && i.timeSeconds > target * STRATEGY_RULES.slowFactor);
  const rushed = timed.filter((i) => !i.correct && i.answered && i.timeSeconds < STRATEGY_RULES.rushedSeconds);
  const sorted = [...items].sort((a, b) => a.position - b.position);
  const middle = Math.ceil(sorted.length / 2);
  const [firstHalf, secondHalf] = [sorted.slice(0, middle), sorted.slice(middle)];
  const halves =
    firstHalf.length >= STRATEGY_RULES.minPerHalf && secondHalf.length >= STRATEGY_RULES.minPerHalf
      ? { first: pct(firstHalf.filter((i) => i.correct).length, firstHalf.length), second: pct(secondHalf.filter((i) => i.correct).length, secondHalf.length) }
      : { first: null, second: null };

  const tips: string[] = [];
  const pace = Math.round(totalSeconds / timed.length);
  if (pace > target * 1.15) {
    tips.push(`Seu ritmo foi de ${minutes(pace)} por questão, acima do ideal (${minutes(target)}). Marque as difíceis e volte a elas no fim, em vez de travar.`);
  } else if (pace < target * 0.5) {
    tips.push(`Você terminou bem antes do tempo (${minutes(pace)} por questão). Use a sobra para reler os enunciados das questões em que ficou em dúvida.`);
  }
  if (slow.length) {
    const lost = slow.reduce((sum, i) => sum + i.timeSeconds, 0);
    tips.push(`Você passou ${minutes(lost)} em ${slow.length === 1 ? 'uma questão que errou' : `${slow.length} questões que errou`} (${slow.map((i) => i.position).join(', ')}). Ao passar de ${minutes(target * STRATEGY_RULES.slowFactor)} numa questão, marque um palpite e siga.`);
  }
  if (rushed.length >= 2) {
    tips.push(`${rushed.length} erros vieram em menos de ${STRATEGY_RULES.rushedSeconds} segundos (${rushed.map((i) => i.position).join(', ')}). Leia o comando da questão até o fim antes de marcar.`);
  }
  if (halves.first !== null && halves.second !== null && halves.first - halves.second >= STRATEGY_RULES.fatigueDrop) {
    tips.push(`O acerto caiu de ${halves.first}% na primeira metade para ${halves.second}% na segunda: sinal de cansaço. Treine simulados completos e faça uma pausa curta no meio da prova.`);
  }
  if (order.length >= 2 && order[0].correctPerHour > order[order.length - 1].correctPerHour) {
    tips.push(`Comece por ${order[0].name}: é onde cada minuto rende mais acertos. Deixe ${order[order.length - 1].name} para depois.`);
  }

  return {
    timedQuestions: timed.length,
    totalSeconds,
    secondsPerQuestion: pace,
    targetSecondsPerQuestion: target,
    order,
    slowMisses: { positions: slow.map((i) => i.position), seconds: slow.reduce((sum, i) => sum + i.timeSeconds, 0) },
    rushedMisses: { positions: rushed.map((i) => i.position) },
    halves,
    tips,
  };
}
