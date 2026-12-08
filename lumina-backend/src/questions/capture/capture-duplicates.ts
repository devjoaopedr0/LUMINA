/**
 * Possíveis duplicatas de uma questão capturada no banco compartilhado.
 * Combina: hash do texto normalizado, semelhança do enunciado e das
 * alternativas, a mesma foto já enviada, e origem (instituição, ano e
 * número). Nada é fundido sozinho: o resultado só orienta o aluno e o revisor.
 */
import { createHash } from 'node:crypto';

export interface DuplicateInput {
  stem: string;
  alternatives: string[];
  institution?: string | null;
  year?: number | null;
  originalNumber?: number | null;
}

export interface DuplicateCandidate extends DuplicateInput {
  id: string;
  textHash?: string | null;
  /** A mesma foto (sha256) foi a origem desta questão. */
  samePhoto?: boolean;
}

export interface DuplicateMatch {
  id: string;
  score: number;
  /** Provável (≥ 0,85) ou possível (≥ 0,55). */
  level: 'PROBABLE' | 'POSSIBLE';
  reasons: string[];
}

export const PROBABLE_DUPLICATE = 0.85;
export const POSSIBLE_DUPLICATE = 0.55;

/** Minúsculas, sem acento, sem pontuação, sem marcação de Markdown/LaTeX nem [ilegível]. */
export function normalizeForMatch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\[ilegivel\]|\[figura[^\]]*\]|!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\\[a-z]+/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Hash só do texto (enunciado + alternativas): pega a mesma questão vinda de fontes diferentes. */
export function textHash(stem: string, alternatives: string[]): string {
  return createHash('sha256').update([stem, ...alternatives].map(normalizeForMatch).join('|')).digest('hex');
}

function shingles(text: string, size = 3): Set<string> {
  const words = normalizeForMatch(text).split(' ').filter(Boolean);
  const out = new Set<string>();
  if (words.length < size) {
    if (words.length) out.add(words.join(' '));
    return out;
  }
  for (let i = 0; i + size <= words.length; i++) out.add(words.slice(i, i + size).join(' '));
  return out;
}

/** Jaccard dos trigramas de palavras (0–1). */
export function textSimilarity(a: string, b: string): number {
  const sa = shingles(a);
  const sb = shingles(b);
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  for (const s of sa) if (sb.has(s)) inter++;
  return inter / (sa.size + sb.size - inter);
}

/** Palavras mais longas do enunciado, para a busca inicial no banco. */
export function searchTerms(stem: string, count = 4): string[] {
  const words = [...new Set(normalizeForMatch(stem).split(' ').filter((w) => w.length >= 6 && !/^\d+$/.test(w)))];
  return words.sort((a, b) => b.length - a.length).slice(0, count);
}

const sameInstitution = (a?: string | null, b?: string | null) => Boolean(a && b && normalizeForMatch(a) === normalizeForMatch(b));

export function scoreDuplicate(input: DuplicateInput, candidate: DuplicateCandidate): DuplicateMatch | null {
  const reasons: string[] = [];
  let score = textSimilarity(input.stem, candidate.stem);
  if (score >= 0.3) reasons.push(`Enunciado ${Math.round(score * 100)}% parecido`);

  if (input.alternatives.length >= 2 && candidate.alternatives.length >= 2) {
    const alt = textSimilarity(input.alternatives.join(' '), candidate.alternatives.join(' '));
    if (alt >= 0.5) reasons.push('Alternativas parecidas');
    score = 0.7 * score + 0.3 * alt;
  }

  const hash = textHash(input.stem, input.alternatives);
  if (candidate.textHash && candidate.textHash === hash) {
    score = 1;
    reasons.unshift('Mesmo texto');
  }
  if (candidate.samePhoto) {
    score = Math.max(score, 0.95);
    reasons.unshift('Mesma foto já enviada');
  }

  const origin = sameInstitution(input.institution, candidate.institution) && input.year && input.year === candidate.year;
  if (origin && input.originalNumber && input.originalNumber === candidate.originalNumber) {
    // Mesma prova e mesmo número: forte, mas o texto ainda precisa lembrar.
    score = Math.max(score, score >= 0.25 ? 0.9 : 0.6);
    reasons.push('Mesma prova, ano e número');
  } else if (origin) {
    score = Math.min(1, score + 0.05);
    reasons.push('Mesma prova e ano');
  }

  if (score < POSSIBLE_DUPLICATE) return null;
  return { id: candidate.id, score: Math.round(score * 100) / 100, level: score >= PROBABLE_DUPLICATE ? 'PROBABLE' : 'POSSIBLE', reasons };
}

export function rankDuplicates(input: DuplicateInput, candidates: DuplicateCandidate[], limit = 5): DuplicateMatch[] {
  return candidates
    .map((c) => scoreDuplicate(input, c))
    .filter((m): m is DuplicateMatch => m !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
