/**
 * Origem declarada e direito de publicar (docs/CAPTURA_INTELIGENTE.md §Direitos).
 *
 * A origem é uma DECLARAÇÃO do aluno, nunca verificada aqui: não dá selo
 * oficial. Guardar no acervo privado vale para qualquer origem. Pedir a
 * publicação no banco compartilhado só vale para:
 * - prova oficial (ENEM ou vestibular, com instituição e ano): o revisor
 *   confere os direitos antes de aprovar;
 * - questão autoral, com o aluno declarando a autoria e autorizando o uso.
 * Livro, apostila, atividade escolar, outra origem ou origem desconhecida
 * ficam no acervo privado: a LUMINA não tem autorização para distribuir.
 */

export const SOURCE_KINDS = ['ENEM', 'VESTIBULAR', 'BOOK', 'HANDOUT', 'SCHOOL', 'AUTHORED', 'OTHER', 'UNKNOWN'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const SOURCE_KIND_LABEL: Record<SourceKind, string> = {
  ENEM: 'ENEM',
  VESTIBULAR: 'Vestibular ou prova de outra instituição',
  BOOK: 'Livro didático',
  HANDOUT: 'Apostila',
  SCHOOL: 'Atividade escolar',
  AUTHORED: 'Questão autoral',
  OTHER: 'Outra origem',
  UNKNOWN: 'Origem desconhecida',
};

/** Vestibulares listados na tela; outra instituição vai por extenso. */
export const KNOWN_INSTITUTIONS = ['FUVEST', 'UERJ', 'UECE', 'UNICAMP', 'UNESP'] as const;

export interface SourceDeclaration {
  kind: SourceKind;
  institution?: string | null;
  year?: number | null;
  semester?: number | null;
  phase?: string | null;
  subject?: string | null;
  originalNumber?: number | null;
  booklet?: string | null;
  sourceUrl?: string | null;
  /** Livro, apostila, escola: título, autor, editora… */
  details?: string | null;
  /** Questão autoral: "fui eu que escrevi". */
  authorshipDeclared?: boolean;
  /** Questão autoral: autoriza a LUMINA a publicar e distribuir. */
  licenseAccepted?: boolean;
}

export type RightsBasis = 'OFFICIAL_EXAM' | 'AUTHORED_LICENSE';

export type PublicationCheck = { allowed: true; basis: RightsBasis } | { allowed: false; reason: string };

export const isExamKind = (kind: SourceKind) => kind === 'ENEM' || kind === 'VESTIBULAR';

/** Instituição efetiva: ENEM é sempre do INEP. */
export function institutionOf(d: SourceDeclaration): string | null {
  if (d.kind === 'ENEM') return 'ENEM';
  return d.institution?.trim() || null;
}

export function checkPublication(d: SourceDeclaration): PublicationCheck {
  if (isExamKind(d.kind)) {
    if (!institutionOf(d)) return { allowed: false, reason: 'Informe a instituição ou o vestibular da prova.' };
    if (!d.year) return { allowed: false, reason: 'Informe o ano da prova.' };
    return { allowed: true, basis: 'OFFICIAL_EXAM' };
  }
  if (d.kind === 'AUTHORED') {
    if (!d.authorshipDeclared) return { allowed: false, reason: 'Confirme que a questão foi escrita por você.' };
    if (!d.licenseAccepted) return { allowed: false, reason: 'Para compartilhar, autorize a LUMINA a publicar a sua questão.' };
    return { allowed: true, basis: 'AUTHORED_LICENSE' };
  }
  const where = d.kind === 'UNKNOWN' ? 'Sem saber a origem' : `Questões de ${SOURCE_KIND_LABEL[d.kind].toLowerCase()}`;
  return {
    allowed: false,
    reason: `${where}, a LUMINA não tem autorização para distribuir o conteúdo. A questão continua no seu acervo privado.`,
  };
}

/** Texto curto da origem, sempre marcado como declarado. */
export function describeSource(d: SourceDeclaration): string {
  const parts: string[] = [];
  if (isExamKind(d.kind)) {
    parts.push([institutionOf(d), d.year, d.semester ? `${d.semester}º semestre` : null].filter(Boolean).join(' '));
    if (d.phase) parts.push(d.phase);
    if (d.booklet) parts.push(`caderno ${d.booklet}`);
    if (d.originalNumber) parts.push(`questão ${d.originalNumber}`);
  } else {
    parts.push(SOURCE_KIND_LABEL[d.kind]);
    if (d.details) parts.push(d.details);
  }
  return `${parts.filter(Boolean).join(' · ')} (origem declarada pelo aluno, não verificada)`.slice(0, 300);
}

/** Licença registrada na cópia que vai ao banco. */
export function licenseFor(basis: RightsBasis, at: Date): string {
  return basis === 'AUTHORED_LICENSE'
    ? `Questão autoral cedida pelo aluno à LUMINA em ${at.toISOString().slice(0, 10)}.`
    : 'Prova oficial declarada pelo aluno: direitos a conferir na revisão.';
}
