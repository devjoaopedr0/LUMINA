/**
 * Tempo por questão no simulado (estratégia de prova, item 36). A cada segundo
 * com a aba ativa, o tempo vai para a questão cujo enunciado está mais visível
 * na tela. É uma estimativa: serve para comparar questões e matérias.
 *
 * Fica salvo no aparelho por simulado: recarregar a página não zera a contagem.
 */

export type QuestionTimes = Record<number, number>;

const STORAGE_PREFIX = "lumina:simulado:tempo:";
/** Teto por questão (6 h): o mesmo limite que a API aceita. */
export const MAX_SECONDS_PER_QUESTION = 6 * 60 * 60;
/** Abaixo disto de área visível, o enunciado não conta como "lido". */
export const MIN_VISIBLE_RATIO = 0.2;

/** A questão mais visível agora; null se nenhuma passa do mínimo. */
export function mostVisible(ratios: ReadonlyMap<number, number>): number | null {
  let best: number | null = null;
  let bestRatio = MIN_VISIBLE_RATIO;
  for (const [position, ratio] of ratios) {
    if (ratio > bestRatio || (ratio === bestRatio && best !== null && position < best)) {
      best = position;
      bestRatio = ratio;
    }
  }
  return best;
}

/** Soma `seconds` à questão, respeitando o teto. Devolve um objeto novo. */
export function addTime(times: QuestionTimes, position: number | null, seconds: number): QuestionTimes {
  if (position === null || !(seconds > 0)) return times;
  const next = Math.min(MAX_SECONDS_PER_QUESTION, (times[position] ?? 0) + seconds);
  return { ...times, [position]: next };
}

/** Respostas com o tempo de cada questão, no formato do envio. */
export function withTimes<T extends { position: number }>(answers: T[], times: QuestionTimes): (T & { timeSeconds?: number })[] {
  return answers.map((answer) => {
    const seconds = Math.round(times[answer.position] ?? 0);
    return seconds > 0 ? { ...answer, timeSeconds: Math.min(seconds, MAX_SECONDS_PER_QUESTION) } : answer;
  });
}

export function loadTimes(simulationId: string, storage: Pick<Storage, "getItem"> = localStorage): QuestionTimes {
  try {
    const raw = storage.getItem(STORAGE_PREFIX + simulationId);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const times: QuestionTimes = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const position = Number(key);
      if (Number.isInteger(position) && typeof value === "number" && value > 0) times[position] = Math.min(value, MAX_SECONDS_PER_QUESTION);
    }
    return times;
  } catch {
    return {};
  }
}

export function saveTimes(simulationId: string, times: QuestionTimes, storage: Pick<Storage, "setItem"> = localStorage): void {
  try {
    storage.setItem(STORAGE_PREFIX + simulationId, JSON.stringify(times));
  } catch {
    // Sem espaço ou modo privado: a contagem segue só na memória.
  }
}

export function clearTimes(simulationId: string, storage: Pick<Storage, "removeItem"> = localStorage): void {
  try {
    storage.removeItem(STORAGE_PREFIX + simulationId);
  } catch {
    // ignore
  }
}

export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  if (total < 60) return `${total} s`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  if (minutes < 60) return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins ? `${hours} h ${mins} min` : `${hours} h`;
}
