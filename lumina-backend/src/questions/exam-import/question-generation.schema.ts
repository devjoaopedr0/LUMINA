/**
 * Questões geradas pela LuminIA "no estilo de" um exame
 * (docs/IMPORTACAO_PROVAS.md). Funções puras, sem banco.
 *
 * - Os assuntos mais cobrados saem das provas importadas (`topicTrends`).
 * - A IA cria questões NOVAS: as provas reais servem só de referência de
 *   estilo, nunca são copiadas, e a questão nunca é apresentada como
 *   previsão nem como oficial.
 * - Cada questão passa por uma segunda leitura que a resolve sem o gabarito
 *   (`parseVerification`) e por uma conferência de semelhança com as reais.
 */
import { QuestionDifficulty } from '@prisma/client';
import { extractJson } from '../../essay-correction/grading/essay-grader';

export const GENERATION_PROMPT_VERSION = 'geracao-estilo-v1';
export const MAX_GENERATED_PER_REQUEST = 5;
/** Semelhança (Jaccard de trigramas de palavras) a partir da qual a questão gerada é recusada: cópia ou paráfrase próxima. */
export const MAX_SIMILARITY = 0.35;
/** Confiança mínima da segunda leitura para publicar direto. */
export const MIN_VERIFY_CONFIDENCE = 0.7;

export interface TrendRow {
  year: number | null;
  subject: string;
  topic: string;
}

export interface TopicTrend {
  topic: string;
  count: number;
  /** Fração das questões da disciplina (0–1). */
  share: number;
  /** Anos em que o assunto apareceu, do mais recente ao mais antigo. */
  years: number[];
}

export interface SubjectTrend {
  subject: string;
  count: number;
  share: number;
  topics: TopicTrend[];
}

const label = (text: string) => text.trim() || 'Sem assunto';

/** Assuntos mais cobrados: disciplina → assuntos, por frequência. */
export function topicTrends(rows: TrendRow[]): { total: number; years: number[]; subjects: SubjectTrend[] } {
  const subjects = new Map<string, { count: number; topics: Map<string, { count: number; years: Set<number> }> }>();
  const years = new Set<number>();
  for (const row of rows) {
    if (row.year) years.add(row.year);
    const subject = label(row.subject);
    const entry = subjects.get(subject) ?? { count: 0, topics: new Map() };
    entry.count += 1;
    const topic = entry.topics.get(label(row.topic)) ?? { count: 0, years: new Set<number>() };
    topic.count += 1;
    if (row.year) topic.years.add(row.year);
    entry.topics.set(label(row.topic), topic);
    subjects.set(subject, entry);
  }
  const total = rows.length;
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return {
    total,
    years: [...years].sort((a, b) => b - a),
    subjects: [...subjects.entries()]
      .map(([subject, entry]) => ({
        subject,
        count: entry.count,
        share: total ? round(entry.count / total) : 0,
        topics: [...entry.topics.entries()]
          .map(([topic, t]) => ({ topic, count: t.count, share: round(t.count / entry.count), years: [...t.years].sort((a, b) => b - a) }))
          .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic)),
      }))
      .sort((a, b) => b.count - a.count || a.subject.localeCompare(b.subject)),
  };
}

export interface StyleExample {
  stem: string;
  alternatives: string[];
}

export const GENERATION_SYSTEM = `Você é a LuminIA, autora de questões da plataforma LUMINA. Você cria questões NOVAS e originais de múltipla escolha para estudantes do ensino médio.
Regras obrigatórias:
- As questões reais que vierem junto servem SÓ de referência de estilo (tamanho, tom, nível, uso de texto de apoio e de contexto). Nunca copie, adapte ou parafraseie essas questões: crie outra situação, outros dados e outro texto.
- Não diga que a questão é de uma prova real, que é uma previsão ou que "vai cair". Ela é uma questão autoral da LUMINA.
- Texto de apoio é escrito por você. Não atribua citações a autores, livros, jornais ou sites reais e não invente referências.
- Exatamente uma alternativa correta; as erradas devem ser plausíveis (erros comuns de raciocínio), sem "todas as anteriores" ou "nenhuma das anteriores".
- Conteúdo correto e atual; números que fecham; sem ambiguidade.
- Fórmulas em LaTeX entre $...$; tabela em Markdown.
- Não use imagens: se a questão precisar de gráfico ou figura, descreva os dados no texto ou use uma tabela.
Responda APENAS com JSON válido.`;

export function generationPrompt(input: {
  examName: string;
  subject: string;
  topic: string | null;
  difficulty: QuestionDifficulty | null;
  count: number;
  alternatives: number;
  examples: StyleExample[];
}): string {
  const examples = input.examples
    .map((e, i) => `Exemplo ${i + 1} (referência de estilo, NÃO copiar):\n${e.stem}\n${e.alternatives.map((a, j) => `${String.fromCharCode(65 + j)}) ${a}`).join('\n')}`)
    .join('\n\n');
  const difficulty = input.difficulty ? { FACIL: 'fácil', MEDIA: 'média', DIFICIL: 'difícil' }[input.difficulty] : 'variada (fácil, média e difícil)';
  return `Crie ${input.count} questão(ões) no estilo do exame ${input.examName}.
Disciplina: ${input.subject}.
Assunto: ${input.topic ?? 'escolha assuntos que o exame costuma cobrar nesta disciplina'}.
Dificuldade: ${difficulty}.
Cada questão com ${input.alternatives} alternativas.

${examples || 'Sem exemplos do exame: siga o estilo conhecido dele.'}

Formato:
{"questoes": [{"enunciado": "texto de apoio (se houver) e comando, parágrafos separados por \\n",
  "alternativas": ["...", "..."],
  "correta": "C",
  "resolucao": "explicação passo a passo de por que a correta está certa e onde as outras erram",
  "assunto": "...", "subassunto": "... ou null",
  "dificuldade": "FACIL | MEDIA | DIFICIL"}]}`;
}

export interface GeneratedQuestion {
  stem: string;
  alternatives: string[];
  /** Posição da correta (1 = A). */
  correct: number;
  explanation: string;
  topic: string | null;
  subtopic: string | null;
  difficulty: QuestionDifficulty;
}

/** Confere as questões geradas. Questão fora do formato é descartada com o motivo. */
export function parseGenerated(raw: string, alternatives: number): { questions: GeneratedQuestion[]; discarded: string[] } {
  let parsed: unknown;
  try {
    parsed = extractJson(raw);
  } catch {
    throw new Error('A geração devolveu uma resposta que não é JSON.');
  }
  const items = parsed && typeof parsed === 'object' && Array.isArray((parsed as { questoes?: unknown }).questoes) ? ((parsed as { questoes: unknown[] }).questoes) : [];
  const questions: GeneratedQuestion[] = [];
  const discarded: string[] = [];
  items.slice(0, MAX_GENERATED_PER_REQUEST).forEach((item, i) => {
    const q = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');
    const stem = text(q.enunciado, 8000);
    const alts = Array.isArray(q.alternativas) ? q.alternativas.map((a) => text(a, 1500).replace(/^[A-Ea-e]\s*[).:-]\s*/, '')).filter(Boolean) : [];
    const letter = text(q.correta, 3).toUpperCase().replace(/[^A-F]/g, '');
    const correct = letter ? letter.charCodeAt(0) - 64 : 0;
    const explanation = text(q.resolucao, 6000);
    const difficultyRaw = text(q.dificuldade, 10).toUpperCase().replace('Í', 'I');
    const problem =
      stem.length < 20 ? 'enunciado curto demais'
      : alts.length !== alternatives ? `veio com ${alts.length} alternativas em vez de ${alternatives}`
      : new Set(alts.map((a) => a.toLowerCase())).size !== alts.length ? 'alternativas repetidas'
      : correct < 1 || correct > alts.length ? 'sem a alternativa correta'
      : explanation.length < 20 ? 'sem resolução'
      : /\b(previs[ãa]o|vai cair|cair[aá] na prova)\b/i.test(stem) ? 'apresentada como previsão'
      : null;
    if (problem) {
      discarded.push(`Questão ${i + 1}: ${problem}.`);
      return;
    }
    questions.push({
      stem,
      alternatives: alts,
      correct,
      explanation,
      topic: text(q.assunto, 120) || null,
      subtopic: text(q.subassunto, 120) || null,
      difficulty: (Object.values(QuestionDifficulty) as string[]).includes(difficultyRaw) ? (difficultyRaw as QuestionDifficulty) : QuestionDifficulty.MEDIA,
    });
  });
  return { questions, discarded };
}

export const VERIFY_SYSTEM = `Você resolve questões de múltipla escolha com cuidado e aponta defeitos. Responda APENAS com JSON válido.`;

export function verifyPrompt(q: Pick<GeneratedQuestion, 'stem' | 'alternatives'>): string {
  return `Resolva a questão. Depois diga se ela tem defeito: mais de uma alternativa correta, nenhuma correta, dado faltando, erro de conteúdo ou ambiguidade.
${q.stem}
${q.alternatives.map((a, i) => `${String.fromCharCode(65 + i)}) ${a}`).join('\n')}

Formato: {"resposta": "C", "confianca": 0.0, "defeito": "descrição do defeito ou null"}`;
}

export interface Verification {
  answer: number | null;
  confidence: number;
  defect: string | null;
}

export function parseVerification(raw: string): Verification {
  let data: Record<string, unknown> = {};
  try {
    const parsed = extractJson(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
  } catch {
    return { answer: null, confidence: 0, defect: 'a conferência não respondeu em JSON' };
  }
  const letter = typeof data.resposta === 'string' ? data.resposta.trim().toUpperCase().replace(/[^A-F]/g, '').slice(0, 1) : '';
  const confidence = typeof data.confianca === 'number' && Number.isFinite(data.confianca) ? Math.min(1, Math.max(0, data.confianca)) : 0;
  const defect = typeof data.defeito === 'string' && data.defeito.trim() && !/^(null|nenhum|não há|sem defeito)/i.test(data.defeito.trim()) ? data.defeito.trim().slice(0, 300) : null;
  return { answer: letter ? letter.charCodeAt(0) - 64 : null, confidence, defect };
}

/** Motivo para não publicar, ou null quando a questão passou nas conferências. */
export function rejection(q: GeneratedQuestion, verification: Verification, similarity: number): string | null {
  if (similarity >= MAX_SIMILARITY) return `parecida demais com uma questão real (${Math.round(similarity * 100)}%)`;
  if (verification.defect) return `a conferência apontou defeito: ${verification.defect}`;
  if (verification.answer !== q.correct) {
    const got = verification.answer ? String.fromCharCode(64 + verification.answer) : 'nenhuma';
    return `a conferência marcou ${got}, e o gabarito gerado é ${String.fromCharCode(64 + q.correct)}`;
  }
  if (verification.confidence < MIN_VERIFY_CONFIDENCE) return 'a conferência não ficou segura da resposta';
  return null;
}
