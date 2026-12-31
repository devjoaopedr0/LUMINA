import type { ExamPaperPage, ExamPaperQuestion } from './api';

/**
 * Navegação da prova por páginas.
 *
 * As funções são puras para que a ordem das páginas e o vínculo
 * questão → página não dependam do estado do componente. O backend já
 * devolve as páginas em ordem crescente; aqui só andamos nessa lista.
 */

export function pageByNumber(
  pages: ExamPaperPage[],
  pageNumber: number,
): ExamPaperPage | null {
  return pages.find((page) => page.pageNumber === pageNumber) ?? null;
}

export function adjacentPage(
  pages: ExamPaperPage[],
  currentPageNumber: number,
  direction: -1 | 1,
): ExamPaperPage | null {
  const index = pages.findIndex((page) => page.pageNumber === currentPageNumber);
  if (index < 0) return null;
  return pages[index + direction] ?? null;
}

/** Posição legível ("2 de 4"), em base 1, ou null se a página não existe. */
export function pagePosition(
  pages: ExamPaperPage[],
  pageNumber: number,
): { index: number; total: number } | null {
  const index = pages.findIndex((page) => page.pageNumber === pageNumber);
  if (index < 0) return null;
  return { index: index + 1, total: pages.length };
}

/** Questões mapeadas na página, preservando a ordem por número da questão. */
export function questionsOnPage(
  questions: ExamPaperQuestion[],
  pageNumber: number,
): ExamPaperQuestion[] {
  return questions.filter((question) => question.pageNumber === pageNumber);
}

// ------------------------------------------------ PDF embutido e importação

type PaperName = { exam?: { name: string }; year: number; edition?: string; bookletName?: string | null; bookletColor?: string | null; language?: string | null; day?: number | null };

const LANGUAGES = ['Espanhol', 'Francês', 'Inglês'];

/**
 * Edição por extenso. No banco ela tem no máximo 40 letras, então o fim pode vir
 * cortado ("Filosofia e Sociologi", "Bran", "Espanh"): completa pelo caderno, pela
 * cor ou pela língua. Se a língua nem coube, entra no fim.
 */
export function editionLabel(paper: PaperName): string {
  // Importadas pela tela da administração: "D2-AZUL", "D2-CD5".
  const imported = /^D([12])-(?:CD(\d+)|(.+))$/.exec(paper.edition ?? '');
  if (imported) {
    const [, day, booklet, color] = imported;
    return `${day}º dia${booklet ? ` · Caderno ${booklet}` : ` (${color!.charAt(0)}${color!.slice(1).toLowerCase()})`}`;
  }
  if (paper.day) return `${paper.day}º dia${paper.bookletColor ? ` (${paper.bookletColor})` : ''}`;
  const parts = (paper.edition ?? '').split(' · ').map((part) => part.trim()).filter(Boolean);
  const cut = (paper.edition ?? '').length >= 40;
  const label = parts.map((part, index) => {
    if (paper.bookletName?.startsWith(part)) return paper.bookletName;
    if (!cut || index !== parts.length - 1) return part;
    if (paper.bookletColor?.startsWith(part)) return paper.bookletColor;
    return LANGUAGES.find((language) => language.startsWith(part)) ?? part;
  });
  if (cut && paper.language && !label.includes(paper.language)) label.push(paper.language);
  return label.join(' · ');
}

/** Sites das próprias bancas; nos outros, o PDF é uma cópia. */
const OFFICIAL_SITES = ['inep.gov.br', 'fuvest.br', 'unicamp.br', 'unesp.br', 'uerj.br', 'uece.br', 'ita.br', 'ime.eb.mil.br'];

/** Site de onde vem a cópia do PDF, ou null quando o link é da própria banca. */
export function copySource(url: string): string | null {
  const host = /^https?:\/\/(?:www\.)?([^/:?#]+)/.exec(url)?.[1];
  return !host || OFFICIAL_SITES.some((site) => host === site || host.endsWith(`.${site}`)) ? null : host;
}

/** "UECE 2025.1 · 2ª fase · Biologia"; sem edição, só "FUVEST 2023". */
export function paperTitle(paper: PaperName): string {
  const name = paper.exam?.name ?? 'Prova';
  const label = editionLabel(paper);
  // "2025.1 · 1ª fase" e "2025-2026 · 1ª fase" já trazem o ano.
  if (label.startsWith(String(paper.year))) return `${name} ${label}`;
  return [`${name} ${paper.year}`, label].filter(Boolean).join(' · ');
}

/** Vestibulares do acervo, com a quantidade de provas; o ENEM vem primeiro. */
export function examsOf<T extends PaperName>(papers: T[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const paper of papers) counts.set(paper.exam?.name ?? 'Prova', (counts.get(paper.exam?.name ?? 'Prova') ?? 0) + 1);
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => Number(b.name === 'ENEM') - Number(a.name === 'ENEM') || a.name.localeCompare(b.name, 'pt-BR'));
}

/** Provas de um vestibular por ano, do mais novo ao mais antigo. */
export function papersByYear<T extends PaperName>(papers: T[], exam: string): { year: number; papers: T[] }[] {
  const years = new Map<number, T[]>();
  for (const paper of papers) {
    if ((paper.exam?.name ?? 'Prova') !== exam) continue;
    years.set(paper.year, [...(years.get(paper.year) ?? []), paper]);
  }
  return [...years]
    .sort(([a], [b]) => b - a)
    .map(([year, list]) => ({ year, papers: list.sort((a, b) => paperTitle(a).localeCompare(paperTitle(b), 'pt-BR', { numeric: true })) }));
}

/** Página do PDF dentro dos limites (1..total). */
export function clampPdfPage(page: number, totalPages: number | null | undefined): number {
  const max = totalPages && totalPages > 0 ? totalPages : Number.MAX_SAFE_INTEGER;
  if (!Number.isFinite(page)) return 1;
  return Math.min(max, Math.max(1, Math.round(page)));
}

/** Mesmo vestibular = mesmo nome de prova (o ENEM tem um registro por ano). */
export function sameExam(a: { examId: string; exam?: { name: string } }, b: { examId: string; exam?: { name: string } }): boolean {
  if (a.examId === b.examId) return true;
  return !!a.exam && !!b.exam && a.exam.name.trim().toLowerCase() === b.exam.name.trim().toLowerCase();
}

export interface ImportLine { year: number; day: 1 | 2; provaUrl: string; gabaritoUrl: string }

/**
 * Lê o lote de importação: uma linha por caderno, "ano; dia; URL da prova;
 * URL do gabarito" (aceita ; , tab ou espaços). Linhas vazias e comentários
 * (#) são ignorados; as inválidas voltam com o número da linha.
 */
export function parseImportLines(text: string): { items: ImportLine[]; errors: string[] } {
  const items: ImportLine[] = [];
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const [yearRaw, dayRaw, provaUrl, gabaritoUrl] = line.split(/[;,\t]|\s+/).map((part) => part.trim()).filter(Boolean);
    const year = Number(yearRaw);
    const day = Number(dayRaw);
    const inep = (url?: string) => !!url && url.startsWith('https://download.inep.gov.br/');
    if (!Number.isInteger(year) || year < 1998 || year > 2100) errors.push(`Linha ${index + 1}: ano inválido.`);
    else if (day !== 1 && day !== 2) errors.push(`Linha ${index + 1}: o dia deve ser 1 ou 2.`);
    else if (!inep(provaUrl) || !inep(gabaritoUrl)) errors.push(`Linha ${index + 1}: as URLs da prova e do gabarito precisam ser do INEP (https://download.inep.gov.br/).`);
    else items.push({ year, day: day as 1 | 2, provaUrl: provaUrl!, gabaritoUrl: gabaritoUrl! });
  });
  return { items, errors };
}
