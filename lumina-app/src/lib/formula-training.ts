/** Treino de memorização do caderno de fórmulas: lembrar antes de ver a resposta. */

export const TRAINING_SIZE = 20;

interface Trainable {
  id: string;
  isMemorized: boolean;
  isPlatform: boolean;
}

export interface TrainingState {
  /** Ids na ordem em que ainda vão aparecer; o primeiro é o cartão atual. */
  queue: string[];
  /** Resultado da primeira tentativa de cada fórmula. */
  firstTry: Record<string, boolean>;
  total: number;
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Monta a rodada: primeiro as que faltam decorar, depois as já sabidas, até o limite. */
export function startTraining(items: Trainable[], random: () => number = Math.random): TrainingState {
  const pending = shuffle(items.filter((f) => !f.isMemorized), random);
  const known = shuffle(items.filter((f) => f.isMemorized), random);
  const queue = [...pending, ...known].slice(0, TRAINING_SIZE).map((f) => f.id);
  return { queue, firstTry: {}, total: queue.length };
}

/** Quem errou volta para o fim da fila e reaparece até acertar; só a primeira tentativa conta. */
export function answerCard(state: TrainingState, knew: boolean): TrainingState {
  const [current, ...rest] = state.queue;
  if (!current) return state;
  return {
    ...state,
    queue: knew ? rest : [...rest, current],
    firstTry: current in state.firstTry ? state.firstTry : { ...state.firstTry, [current]: knew },
  };
}

/** O que muda no caderno depois da rodada (itens do acervo são só leitura). */
export function trainingChanges(items: Trainable[], firstTry: Record<string, boolean>): { id: string; isMemorized: boolean }[] {
  return items
    .filter((f) => !f.isPlatform && f.id in firstTry && f.isMemorized !== firstTry[f.id])
    .map((f) => ({ id: f.id, isMemorized: firstTry[f.id] }));
}
