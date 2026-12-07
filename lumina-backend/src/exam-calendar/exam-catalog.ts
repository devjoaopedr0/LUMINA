/**
 * Calendário de provas e vestibulares (revisão de véspera).
 *
 * Não existe API oficial com as datas dos vestibulares: o INEP e as bancas
 * publicam em editais e páginas próprias, e raspar essas páginas quebra a cada
 * mudança de site. Por isso as datas ficam aqui, num catálogo revisado:
 * - CONFIRMADA: data oficial, com o link da fonte.
 * - PREVISTA: enquanto a banca não divulga, a data sai do padrão da própria
 *   prova (mesmo domingo do mesmo mês do ano anterior; no ENEM, o 1º domingo a
 *   partir de 3 de novembro, que acertou 2023, 2024, 2025 e 2026).
 * Quando a data sair, basta incluir a edição em CONFIRMED: a prova marcada pelo
 * aluno usa a mesma chave e passa a mostrar a data oficial sozinha.
 *
 * Datas em "AAAA-MM-DD" (dia de Brasília), sem hora: evita erro de fuso.
 */

export type ExamDateStatus = 'CONFIRMADA' | 'PREVISTA';

/** Que parte do material da véspera vale para a prova (ver lumina-app/src/lib/eve-review.ts). */
export type EveFocus = 'ENEM_DIA_1' | 'ENEM_DIA_2' | 'OUTRA';

export interface ExamPhase {
  /** Identifica a prova e a fase: "enem-1", "fuvest-2"... */
  id: string;
  exam: string;
  phase: string;
  description: string;
  /** Dias seguidos de prova (2ª fase em dois dias = 2). */
  days: number;
  focus: EveFocus;
  /** Regra da previsão a partir da última data confirmada. */
  predict: 'enem' | 'same-weekday';
}

export const EXAM_PHASES: ExamPhase[] = [
  { id: 'enem-1', exam: 'ENEM', phase: '1º dia', description: 'Linguagens, Ciências Humanas e Redação', days: 1, focus: 'ENEM_DIA_1', predict: 'enem' },
  { id: 'enem-2', exam: 'ENEM', phase: '2º dia', description: 'Ciências da Natureza e Matemática', days: 1, focus: 'ENEM_DIA_2', predict: 'enem' },
  { id: 'fuvest-1', exam: 'Fuvest', phase: '1ª fase', description: 'Prova objetiva (USP)', days: 1, focus: 'OUTRA', predict: 'same-weekday' },
  { id: 'fuvest-2', exam: 'Fuvest', phase: '2ª fase', description: 'Provas discursivas, em dois dias', days: 2, focus: 'OUTRA', predict: 'same-weekday' },
  { id: 'unicamp-1', exam: 'Unicamp', phase: '1ª fase', description: 'Prova objetiva', days: 1, focus: 'OUTRA', predict: 'same-weekday' },
  { id: 'unicamp-2', exam: 'Unicamp', phase: '2ª fase', description: 'Provas discursivas e redação, em dois dias', days: 2, focus: 'OUTRA', predict: 'same-weekday' },
  { id: 'unesp-1', exam: 'Unesp', phase: '1ª fase', description: 'Prova objetiva', days: 1, focus: 'OUTRA', predict: 'same-weekday' },
  { id: 'unesp-2', exam: 'Unesp', phase: '2ª fase', description: 'Provas discursivas e redação, em dois dias', days: 2, focus: 'OUTRA', predict: 'same-weekday' },
  { id: 'uerj-ed', exam: 'Uerj', phase: 'Exame Discursivo', description: 'Redação e duas provas específicas', days: 1, focus: 'OUTRA', predict: 'same-weekday' },
];

export interface ConfirmedDate {
  phaseId: string;
  /** Primeiro dia de prova. */
  date: string;
  source: string;
}

/** Datas oficiais conferidas em 06/12/2026. Incluir as novas edições aqui. */
export const CONFIRMED: ConfirmedDate[] = [
  { phaseId: 'enem-1', date: '2026-11-08', source: 'https://www.gov.br/inep/pt-br/areas-de-atuacao/avaliacao-e-exames-educacionais/enem' },
  { phaseId: 'enem-2', date: '2026-11-15', source: 'https://www.gov.br/inep/pt-br/areas-de-atuacao/avaliacao-e-exames-educacionais/enem' },
  { phaseId: 'fuvest-1', date: '2026-11-01', source: 'https://www.fuvest.br/fuvest-2027-fuvest-divulga-datas-da-1a-e-da-2a-fase-do-vestibular-2027/' },
  { phaseId: 'fuvest-2', date: '2026-12-06', source: 'https://www.fuvest.br/fuvest-2027-fuvest-divulga-datas-da-1a-e-da-2a-fase-do-vestibular-2027/' },
  { phaseId: 'unicamp-1', date: '2026-10-18', source: 'https://www.unicamp.br/noticias/2026/08/03/unicamp-abre-as-inscricoes-para-o-vestibular-2027-com-dois-novos-cursos-e-duas-novas-cidades-de-prova/' },
  { phaseId: 'unicamp-2', date: '2026-11-29', source: 'https://www.unicamp.br/noticias/2026/08/03/unicamp-abre-as-inscricoes-para-o-vestibular-2027-com-dois-novos-cursos-e-duas-novas-cidades-de-prova/' },
  { phaseId: 'unesp-1', date: '2026-11-22', source: 'https://www.agenciasp.sp.gov.br/vestibular-2027-unesp-divulga-calendario-de-inscricoes-com-datas-de-provas-e-divulgacao-de-resultados/' },
  { phaseId: 'unesp-2', date: '2026-12-13', source: 'https://www.agenciasp.sp.gov.br/vestibular-2027-unesp-divulga-calendario-de-inscricoes-com-datas-de-provas-e-divulgacao-de-resultados/' },
  { phaseId: 'uerj-ed', date: '2026-11-29', source: 'https://www.vestibular.uerj.br/' },
];

export interface CatalogExam {
  /** Chave estável: fase + ano da prova ("fuvest-1:2027"). A previsão e a confirmação usam a mesma. */
  key: string;
  phaseId: string;
  title: string;
  description: string;
  date: string;
  /** Último dia, quando a prova dura mais de um dia. */
  endDate: string | null;
  status: ExamDateStatus;
  source: string | null;
  focus: EveFocus;
}

// ---- datas sem fuso: tudo em UTC meio-dia não importa, só o dia ----

function parse(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function format(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(day: string, days: number): string {
  const date = parse(day);
  date.setUTCDate(date.getUTCDate() + days);
  return format(date);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parse(to).getTime() - parse(from).getTime()) / 86_400_000);
}

/** O n-ésimo dia da semana `weekday` (0 = domingo) do mês; se não existir, o último. */
function nthWeekday(year: number, month: number, weekday: number, nth: number): string {
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  let day = 1 + offset + 7 * (nth - 1);
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  while (day > lastDay) day -= 7;
  return format(new Date(Date.UTC(year, month, day)));
}

/** Previsão para o ano `year`, a partir de uma data confirmada de outro ano. */
export function predictDate(phase: ExamPhase, confirmed: string, year: number): string {
  const base = parse(confirmed);
  if (phase.predict === 'enem') {
    // 1º domingo a partir de 3/11; o 2º dia é uma semana depois.
    const firstSunday = nthWeekday(year, 10, 0, 1);
    const day1 = Number(firstSunday.slice(8)) < 3 ? addDays(firstSunday, 7) : firstSunday;
    return phase.id === 'enem-2' ? addDays(day1, 7) : day1;
  }
  const nth = Math.ceil(base.getUTCDate() / 7);
  return nthWeekday(year, base.getUTCMonth(), base.getUTCDay(), nth);
}

function entry(phase: ExamPhase, date: string, status: ExamDateStatus, source: string | null): CatalogExam {
  const year = Number(date.slice(0, 4));
  return {
    key: `${phase.id}:${year}`,
    phaseId: phase.id,
    title: `${phase.exam} ${year} · ${phase.phase}`,
    description: phase.description,
    date,
    endDate: phase.days > 1 ? addDays(date, phase.days - 1) : null,
    status,
    source,
    focus: phase.focus,
  };
}

/**
 * Provas a partir de `today` (inclui as que estão acontecendo), até
 * `horizonDays` à frente: a confirmada, se houver; senão a prevista.
 */
export function upcomingCatalog(today: string, horizonDays = 550, confirmed: ConfirmedDate[] = CONFIRMED): CatalogExam[] {
  const limit = addDays(today, horizonDays);
  const out: CatalogExam[] = [];
  for (const phase of EXAM_PHASES) {
    const known = confirmed.filter((c) => c.phaseId === phase.id).sort((a, b) => a.date.localeCompare(b.date));
    if (!known.length) continue;
    const latest = known[known.length - 1];
    const years = new Set<number>();
    for (const c of known) {
      const e = entry(phase, c.date, 'CONFIRMADA', c.source);
      if ((e.endDate ?? e.date) >= today && e.date <= limit) out.push(e);
      years.add(Number(c.date.slice(0, 4)));
    }
    for (let year = Number(latest.date.slice(0, 4)) + 1; year <= Number(limit.slice(0, 4)); year++) {
      if (years.has(year)) continue;
      const e = entry(phase, predictDate(phase, latest.date, year), 'PREVISTA', null);
      if ((e.endDate ?? e.date) >= today && e.date <= limit) out.push(e);
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

/** Uma prova do catálogo pela chave, confirmada ou prevista; null se a chave não existe. */
export function catalogExam(key: string, confirmed: ConfirmedDate[] = CONFIRMED): CatalogExam | null {
  const [phaseId, yearText] = key.split(':');
  const phase = EXAM_PHASES.find((p) => p.id === phaseId);
  const year = Number(yearText);
  if (!phase || !Number.isInteger(year) || year < 2000 || year > 2100) return null;
  const known = confirmed.filter((c) => c.phaseId === phase.id).sort((a, b) => a.date.localeCompare(b.date));
  const exact = known.find((c) => Number(c.date.slice(0, 4)) === year);
  if (exact) return entry(phase, exact.date, 'CONFIRMADA', exact.source);
  if (!known.length) return null;
  return entry(phase, predictDate(phase, known[known.length - 1].date, year), 'PREVISTA', null);
}
