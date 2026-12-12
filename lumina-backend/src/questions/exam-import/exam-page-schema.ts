/**
 * Importação de provas em PDF (docs/IMPORTACAO_PROVAS.md): o pedido ao
 * modelo de visão para ler uma página da prova e a conferência do que ele
 * devolve. Funções puras, sem banco.
 *
 * Cada página é lida com a anterior e a seguinte ao lado:
 * - só entram as questões que COMEÇAM na página atual;
 * - a anterior serve para o texto de apoio compartilhado ("Texto para as questões 3 e 4");
 * - a seguinte serve para completar a questão que continua.
 * Assim cada leitura é independente: dá para ler em paralelo, repetir uma
 * página e retomar de onde parou.
 *
 * Cada questão passa pela mesma conferência da Captura Inteligente
 * (`parseCaptureReading`): nada de gabarito, [ilegível] no que não deu
 * para ler, tipo e classificação conferidos.
 */
import { QuestionDifficulty, QuestionType } from '@prisma/client';
import { extractJson } from '../../essay-correction/grading/essay-grader';
import { normalizeSubject } from '../../simulations/question-ocr';
import type { BankQuestionDto } from '../exam-bank/exam-bank.dto';
import {
  CaptureNotReadableError,
  CaptureReading,
  CaptureSchemaError,
  CAPTURE_AREAS,
  parseCaptureReading,
  stemMarkdown,
} from '../capture/question-capture-schema';

export const EXAM_PAGE_PROMPT_VERSION = 'prova-pdf-v2';
/** Páginas por prova (o ENEM tem 32 por dia; com folga para provas longas). */
export const MAX_EXAM_PAGES = 80;
/** Texto extraído do PDF por página, no máximo (o resto é cortado). */
export const MAX_PAGE_TEXT = 12000;

export type PageSlot = 'ANTERIOR' | 'ATUAL' | 'SEGUINTE';

export const EXAM_PAGE_SYSTEM = `Você transcreve questões de provas oficiais de vestibular e do ENEM a partir das páginas do PDF da prova.
Você recebe até três imagens, sempre nesta ordem: a página ANTERIOR (se houver), a página ATUAL e a página SEGUINTE (se houver). Junto vem o texto extraído do PDF de cada uma, quando existe.
Regras obrigatórias:
- Transcreva SOMENTE as questões cujo número aparece na página ATUAL. Questão que começou na página ANTERIOR já foi transcrita com ela: ignore.
- Se uma questão da página ATUAL continua na SEGUINTE, complete-a com o que está na SEGUINTE.
- Texto de apoio compartilhado ("Texto para as questões 3 e 4", "Leia o texto para responder às questões…"), mesmo que esteja na página ANTERIOR, é copiado em "textos_apoio" de cada questão que o usa.
- Transcreva EXATAMENTE como está: não resolva, não corrija, não resuma e não complete trechos. Nunca indique a alternativa correta nem escreva resolução.
- O texto extraído do PDF ajuda a acertar letras, acentos e números, mas pode vir fora de ordem ou com fórmulas quebradas: a imagem manda na estrutura.
- Trecho que não dá para ler vira [ilegível] e é copiado em "trechos_ilegiveis". Nunca invente.
- Fórmulas em LaTeX entre $...$; tabela em Markdown (| a | b |, linha | --- | --- |).
- Imagem, gráfico, diagrama, mapa ou ilustração entra em "elementos_visuais", com a página em que está ("ANTERIOR", "ATUAL" ou "SEGUINTE") e a caixa em volta dela, em frações da página (0 a 1, origem no canto superior esquerdo). No enunciado, marque o lugar com [Figura N] (N conta as figuras da questão, a partir de 1).
- Alternativa que é imagem (gráfico, esquema, figura, tabela desenhada) e não texto: o "texto" dela é só o marcador [Figura N], e cada uma dessas alternativas é uma figura própria em "elementos_visuais", com a caixa SÓ daquela alternativa (sem a letra) e "alternativa" com a letra dela. Nunca deixe o texto da alternativa vazio.
- Ignore capa, instruções gerais da prova, cabeçalhos, rodapés, números de página, códigos de barras e folhas de rascunho.
Responda APENAS com JSON válido.`;

export const EXAM_PAGE_PROMPT = `Formato:
{"questoes": [
  {"numero": 12,
   "tipo": "MULTIPLA_ESCOLHA | VERDADEIRO_FALSO | SOMATORIO | NUMERICA | RESPOSTA_CURTA | DISCURSIVA | REDACAO | SUBITENS",
   "textos_apoio": [{"texto": "...", "fonte": "referência impressa ou null"}],
   "enunciado": "comando da questão, parágrafos separados por \\n",
   "instrucoes": "instruções complementares ou null",
   "alternativas": [{"letra": "A", "texto": "...", "completa": true}],
   "proposicoes": [{"rotulo": "01", "texto": "..."}],
   "subitens": [{"rotulo": "a", "enunciado": "..."}],
   "elementos_visuais": [{"tipo": "IMAGEM | GRAFICO | TABELA | DIAGRAMA | MAPA | ILUSTRACAO | FORMULA", "pagina": "ATUAL", "caixa": {"x": 0.1, "y": 0.2, "largura": 0.5, "altura": 0.3}, "descricao": "...", "necessario": true, "transcrito": false, "alternativa": "letra da alternativa que é esta imagem, ou null"}],
   "trechos_ilegiveis": ["..."],
   "classificacao": {"area": "uma de: ${CAPTURE_AREAS.join(', ')}", "disciplina": "...", "assunto": "...", "subassunto": "... ou null", "dificuldade": "FACIL | MEDIA | DIFICIL"},
   "inferidos": ["tipo, area, disciplina, assunto, subassunto ou dificuldade, quando deduzidos"],
   "confianca": 0.0,
   "observacoes": "problemas da página ou null"}
 ],
 "observacoes": "algo sobre a página inteira (ex.: só instruções, página de redação) ou null"}
Página ATUAL sem questão (capa, instruções, rascunho): {"questoes": [], "observacoes": "..."}.`;

/** Texto do pedido com as páginas que vão junto, na ordem das imagens. */
export function examPagePrompt(slots: { slot: PageSlot; pageNumber: number; text: string | null }[]): string {
  const blocks = slots.map(({ slot, pageNumber, text }, i) => {
    const clean = (text ?? '').replace(/\s+\n/g, '\n').trim().slice(0, MAX_PAGE_TEXT);
    return `Imagem ${i + 1}: página ${slot} (página ${pageNumber} do PDF).\nTexto extraído do PDF:\n${clean || '(sem texto: PDF escaneado)'}`;
  });
  return `${blocks.join('\n\n')}\n\n${EXAM_PAGE_PROMPT}`;
}

export interface FigureBox {
  /** Frações da página (0 a 1), origem no canto superior esquerdo. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExamPageFigure {
  /** N do marcador [Figura N] no enunciado. */
  index: number;
  /** Página do PDF onde a figura está. */
  pageNumber: number;
  box: FigureBox | null;
  description: string;
  required: boolean;
  kind: string;
  /** Letra da alternativa que é esta imagem; null quando a figura é do enunciado. */
  alternative: string | null;
}

/** Marcador [Figura N] (também "Imagem N" e "Gráfico N"), como a leitura escreve. */
export function figureMarker(index: number): RegExp {
  return new RegExp(String.raw`[ \t]*\[(?:figura|imagem|gráfico|grafico)\s*${index}\][ \t]*`, 'i');
}

/** Algum marcador [Figura N] ainda sem a imagem recortada. */
export const ANY_FIGURE_MARKER = /\[(?:figura|imagem|gráfico|grafico)\s*\d+\]/i;

export interface ExamPageQuestion {
  number: number;
  reading: CaptureReading;
  figures: ExamPageFigure[];
}

export interface ExamPageReading {
  questions: ExamPageQuestion[];
  /** Questões que vieram sem número ou ilegíveis: avisos para a equipe. */
  skipped: string[];
  notes: string | null;
}

function box(value: unknown): FigureBox | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const n = (k: string) => (typeof v[k] === 'number' && Number.isFinite(v[k]) ? (v[k] as number) : NaN);
  let [x, y, width, height] = [n('x'), n('y'), n('largura'), n('altura')];
  if ([x, y, width, height].some(Number.isNaN)) return null;
  // Alguns modelos devolvem porcentagem (0–100): normaliza.
  if ([x, y, width, height].some((c) => c > 1.5)) [x, y, width, height] = [x / 100, y / 100, width / 100, height / 100];
  x = Math.min(Math.max(0, x), 1);
  y = Math.min(Math.max(0, y), 1);
  width = Math.min(Math.max(0, width), 1 - x);
  height = Math.min(Math.max(0, height), 1 - y);
  if (width < 0.02 || height < 0.02) return null;
  const round = (c: number) => Math.round(c * 10000) / 10000;
  return { x: round(x), y: round(y), width: round(width), height: round(height) };
}

/**
 * Alternativa que veio sem texto mas tem uma imagem com a letra dela: o texto
 * vira o marcador [Figura N], para não sumir na conferência da captura.
 */
function imageAlternatives(alternatives: unknown, visuals: unknown[]): unknown {
  if (!Array.isArray(alternatives)) return alternatives;
  const letterOf = (v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v) && typeof (v as Record<string, unknown>).alternativa === 'string'
      ? String((v as Record<string, unknown>).alternativa).trim().toUpperCase().replace(/[^A-Z]/g, '')
      : '';
  return alternatives.map((item, i) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const entry = item as Record<string, unknown>;
    if (typeof entry.texto === 'string' && entry.texto.trim()) return entry;
    const letter = (typeof entry.letra === 'string' ? entry.letra : String.fromCharCode(65 + i)).trim().toUpperCase().replace(/[^A-Z]/g, '');
    const index = visuals.findIndex((v) => letter && letterOf(v) === letter);
    return index >= 0 ? { ...entry, texto: `[Figura ${index + 1}]` } : entry;
  });
}

function questionNumber(value: unknown): number | null {
  const raw = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.replace(/^quest[ãa]o\s*/i, '').replace(/[^\d]/g, '')) : NaN;
  return Number.isInteger(raw) && raw >= 1 && raw <= 999 ? raw : null;
}

/**
 * Confere a leitura de uma página. `slots` diz qual página do PDF é cada
 * imagem. Lança CaptureSchemaError quando a resposta toda está fora do formato.
 */
export function parseExamPage(raw: string, slots: { slot: PageSlot; pageNumber: number }[]): ExamPageReading {
  let parsed: unknown;
  try {
    parsed = extractJson(raw);
  } catch {
    throw new CaptureSchemaError('A leitura devolveu uma resposta que não é JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new CaptureSchemaError('A leitura veio fora do formato esperado (raiz).');
  const data = parsed as Record<string, unknown>;
  if (data.questoes !== undefined && data.questoes !== null && !Array.isArray(data.questoes)) throw new CaptureSchemaError('A leitura veio fora do formato esperado (questoes).');
  const items = ((data.questoes as unknown[] | undefined) ?? []).slice(0, 40);
  const pageOf = new Map(slots.map((s) => [s.slot, s.pageNumber]));
  const current = pageOf.get('ATUAL') ?? slots[0]?.pageNumber ?? 1;

  const questions: ExamPageQuestion[] = [];
  const skipped: string[] = [];
  const seen = new Set<number>();
  items.forEach((item, i) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      skipped.push(`Item ${i + 1} fora do formato.`);
      return;
    }
    const entry = item as Record<string, unknown>;
    const number = questionNumber(entry.numero);
    if (number === null) {
      skipped.push(`Uma questão veio sem número (item ${i + 1}): confira a página ${current}.`);
      return;
    }
    if (seen.has(number)) {
      skipped.push(`A questão ${number} apareceu duas vezes na leitura da página ${current}.`);
      return;
    }
    const rawVisuals = Array.isArray(entry.elementos_visuais) ? entry.elementos_visuais.slice(0, 12) : [];
    let reading: CaptureReading;
    try {
      // A conferência da captura espera a página como número: 1, 2 ou 3 na ordem das imagens.
      const visuals = rawVisuals.map((v) => {
        if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
        const slot = String((v as Record<string, unknown>).pagina ?? 'ATUAL').toUpperCase() as PageSlot;
        const index = slots.findIndex((s) => s.slot === slot);
        return { ...(v as object), pagina: index >= 0 ? index + 1 : slots.findIndex((s) => s.slot === 'ATUAL') + 1 };
      });
      reading = parseCaptureReading(
        JSON.stringify({ ...entry, legivel: true, numero_original: String(number), elementos_visuais: visuals, alternativas: imageAlternatives(entry.alternativas, rawVisuals) }),
        Math.max(1, slots.length),
      );
    } catch (error) {
      if (error instanceof CaptureNotReadableError || error instanceof CaptureSchemaError) {
        skipped.push(`Questão ${number}: ${error.message}`);
        return;
      }
      throw error;
    }
    seen.add(number);
    const labels = new Set(reading.alternatives.map((a) => a.label));
    const figures: ExamPageFigure[] = reading.visuals.map((visual, index) => {
      const rawVisual = rawVisuals[index] as Record<string, unknown> | undefined;
      // A alternativa vem do campo "alternativa" ou, se faltar, da alternativa cujo texto é o marcador.
      const declared = typeof rawVisual?.alternativa === 'string' ? rawVisual.alternativa.trim().toUpperCase().replace(/[^A-Z]/g, '') : '';
      const byMarker = reading.alternatives.find((a) => figureMarker(index + 1).test(a.text))?.label ?? null;
      const alternative = byMarker ?? (declared && labels.has(declared) ? declared : null);
      return {
        index: index + 1,
        pageNumber: slots[visual.page - 1]?.pageNumber ?? current,
        box: box(rawVisual?.caixa),
        description: visual.description,
        // Alternativa em imagem sempre precisa da figura: sem ela, a questão não tem resposta.
        required: alternative !== null || (visual.required && !visual.transcribed),
        kind: visual.kind,
        alternative,
      };
    });
    questions.push({ number, reading, figures });
  });

  const notes = typeof data.observacoes === 'string' && data.observacoes.trim() ? data.observacoes.trim().slice(0, 400) : null;
  return { questions: questions.sort((a, b) => a.number - b.number), skipped, notes };
}

const DIFFICULTY_DEFAULT = QuestionDifficulty.MEDIA;

/** Afirmações (V/F) e proposições (somatório) sem gabarito vão para o enunciado, como na captura. */
function statementsText(reading: CaptureReading): string {
  if (reading.type === QuestionType.SUMMATION) return reading.propositions.map((p) => `${p.label.padStart(2, '0')}) ${p.text}`).join('\n\n');
  if (reading.type === QuestionType.TRUE_FALSE) return reading.propositions.map((p, i) => `${p.label || i + 1}. ${p.text}`).join('\n\n');
  return '';
}

/**
 * Leitura de uma questão → rascunho para o banco, ligado ao caderno. A
 * múltipla escolha vai sem alternativa marcada: quem marca é o gabarito
 * oficial (`applyAnswerKey`). Os outros formatos vão sem resposta.
 */
export function toBankDraft(
  question: ExamPageQuestion,
  context: { examId: string; paperId: string; sourceUrl: string | null },
): BankQuestionDto {
  const { reading } = question;
  const stem = [stemMarkdown(reading), statementsText(reading)].filter(Boolean).join('\n\n');
  const base = {
    stem,
    // Nome único por disciplina ("Português" e "Língua Portuguesa" separavam o filtro); fora da lista, fica como veio.
    subject: (reading.classification.subject && normalizeSubject(reading.classification.subject)) || reading.classification.subject || reading.classification.area || 'A classificar',
    topic: reading.classification.topic ?? undefined,
    difficulty: reading.classification.difficulty ?? DIFFICULTY_DEFAULT,
    examId: context.examId,
    paperId: context.paperId,
    examNumber: question.number,
    pageNumber: question.figures.length ? Math.min(...question.figures.map((f) => f.pageNumber)) : undefined,
    sourceUrl: context.sourceUrl ?? undefined,
  };
  if (reading.type === QuestionType.MULTIPLE_CHOICE && reading.alternatives.length >= 2) {
    return { ...base, type: QuestionType.MULTIPLE_CHOICE, alternatives: reading.alternatives.slice(0, 6).map((a) => ({ text: a.text, isCorrect: false })) } as BankQuestionDto;
  }
  if (reading.type === QuestionType.COMPOSITE && reading.parts.length) {
    return {
      ...base,
      type: QuestionType.COMPOSITE,
      parts: reading.parts.map((p) => ({ partLabel: p.label, type: QuestionType.DISCURSIVE, stem: p.stem })),
    } as BankQuestionDto;
  }
  // Somatório e V/F sem gabarito, e múltipla escolha sem alternativas legíveis: ficam como discursiva até a revisão.
  const type =
    reading.type === QuestionType.MULTIPLE_CHOICE || reading.type === QuestionType.TRUE_FALSE || reading.type === QuestionType.SUMMATION || reading.type === QuestionType.ESSAY
      ? QuestionType.DISCURSIVE
      : reading.type;
  return { ...base, type } as BankQuestionDto;
}

// A resposta vem como número da alternativa (A=1 … E=5, anulada=0), não como
// cópia do quadro: gabarito oficial é público, e repetir o texto dele fazia o
// Gemini bloquear a saída por "recitação" (teste de 08/12/2026, ENEM 2024).
export const ANSWER_KEY_SYSTEM = `Você lê gabaritos oficiais de provas a partir de imagens, sem resolver nada.
Para cada questão, informe a posição da alternativa correta: A=1, B=2, C=3, D=4, E=5. Questão anulada vira 0.
Se a página tiver mais de um tipo de prova ou cor de caderno, use só o caderno pedido e diga em "observacoes" quais existem.
Responda APENAS com JSON válido.`;

export function answerKeyPrompt(booklet: string | null): string {
  return `${booklet ? `Caderno pedido: ${booklet}.\n` : ''}Formato: {"respostas": [[1, 1], [2, 3], [3, 0]], "observacoes": "cadernos ou tipos encontrados, problemas de leitura, ou null"}
Cada par é [número da questão, posição da correta].`;
}

const POSITION_LETTER = ['ANULADA', 'A', 'B', 'C', 'D', 'E'];

/** Letra a partir do que a IA mandou: posição 0–5, letra A–E ou "anulada". */
function answerValue(value: unknown): string | null {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 && value <= 5 ? POSITION_LETTER[value] : null;
  const answer = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (/^[0-5]$/.test(answer)) return POSITION_LETTER[Number(answer)];
  if (/^[A-E]$/.test(answer)) return answer;
  return /^ANULAD/.test(answer) ? 'ANULADA' : null;
}

/** Confere o gabarito lido pela IA. Mantém só número → A–E ou ANULADA. */
export function parseAnswerKeyReading(raw: string): { answers: Record<string, string>; notes: string | null } {
  let parsed: unknown;
  try {
    parsed = extractJson(raw);
  } catch {
    throw new CaptureSchemaError('A leitura do gabarito não veio em JSON.');
  }
  const data = (parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}) as Record<string, unknown>;
  // Pares [número, posição] (formato pedido) ou objeto { "91": "B" } (aceito também).
  const pairs: [unknown, unknown][] = Array.isArray(data.respostas)
    ? (data.respostas as unknown[]).filter((p): p is unknown[] => Array.isArray(p) && p.length >= 2).map((p) => [p[0], p[1]])
    : data.respostas && typeof data.respostas === 'object'
      ? Object.entries(data.respostas as Record<string, unknown>)
      : [];
  const answers: Record<string, string> = {};
  for (const [key, value] of pairs.slice(0, 400)) {
    const number = questionNumber(key);
    const answer = answerValue(value);
    if (number !== null && answer) answers[String(number)] = answer;
  }
  const notes = typeof data.observacoes === 'string' && data.observacoes.trim() ? data.observacoes.trim().slice(0, 400) : null;
  return { answers, notes };
}

// ---------------------------------------------------------------------------
// Conferência do texto da página
// ---------------------------------------------------------------------------
// A IA às vezes deixa uma parte da página de fora sem avisar (FUVEST 2027,
// questão 21: a tabela inteira sumiu, e outra leitura da mesma página trouxe
// a tabela). O PDF tem o texto da página: o que dele não aparece em nenhuma
// questão é sinal de que faltou algo. Sem IA a mais, só comparando palavras.

/** Parte do texto da página que, a partir daqui, a questão manda conferir. */
export const UNCOVERED_RATIO = 0.15;
/** Menos palavras que isso fora das questões não vale o aviso (rótulos de gráfico, créditos). */
export const UNCOVERED_MIN_WORDS = 15;

const normalizeWord = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Palavras de 5 letras ou mais, sem acento: o bastante para comparar sem pegar artigos e números. */
export function pageWords(text: string | null | undefined): string[] {
  return normalizeWord(text ?? '').match(/[a-z]{5,}/g) ?? [];
}

/** Palavras que aparecem em metade ou mais das páginas do caderno: cabeçalho, rodapé, nome da prova. */
export function commonPageWords(pageTexts: (string | null | undefined)[]): Set<string> {
  const filled = pageTexts.filter((t) => t?.trim());
  const count = new Map<string, number>();
  for (const text of filled) for (const word of new Set(pageWords(text))) count.set(word, (count.get(word) ?? 0) + 1);
  return new Set([...count].filter(([, n]) => filled.length >= 4 && n >= filled.length / 2).map(([word]) => word));
}

export interface PageCoverage {
  /** Fração das palavras da página (sem cabeçalho e rodapé) que não está em nenhuma questão. */
  ratio: number;
  total: number;
  /** Algumas palavras que ficaram de fora, para a equipe achar o trecho. */
  sample: string[];
  flagged: boolean;
}

/** Quanto do texto da página entrou nas questões lidas (e nas da página anterior, que podem continuar nesta). */
export function pageCoverage(pageText: string | null | undefined, coveredTexts: string[], ignore: Set<string> = new Set()): PageCoverage {
  const words = pageWords(pageText).filter((w) => !ignore.has(w));
  if (!words.length) return { ratio: 0, total: 0, sample: [], flagged: false };
  const covered = new Set(coveredTexts.flatMap((t) => pageWords(t)));
  const missing = words.filter((w) => !covered.has(w));
  const ratio = missing.length / words.length;
  return {
    ratio,
    total: words.length,
    sample: [...new Set(missing)].slice(0, 12),
    flagged: ratio >= UNCOVERED_RATIO && missing.length >= UNCOVERED_MIN_WORDS,
  };
}

/** Todo o texto que a leitura transcreveu de uma questão (enunciado com textos de apoio, alternativas e subitens). */
export function questionTexts(question: ExamPageQuestion): string[] {
  const { reading } = question;
  return [stemMarkdown(reading), statementsText(reading), ...reading.alternatives.map((a) => a.text), ...reading.parts.map((p) => p.stem)].filter(Boolean);
}

export function coverageWarning(coverage: PageCoverage): string {
  return `${Math.round(coverage.ratio * 100)}% do texto desta página do PDF não está em nenhuma questão (por exemplo: ${coverage.sample.slice(0, 6).join(', ')}). Confira se faltou texto de apoio, tabela ou alternativa. Se o trecho estiver numa figura que será recortada, está tudo certo.`;
}

/** Aviso da leitura sobre figura por recortar (questions/capture/question-capture-schema.ts). */
const FIGURE_WARNING = /^A questão depende de \d+ imagem/;

/**
 * Avisos que ainda valem: o de "recorte a figura" sai quando todas as figuras
 * obrigatórias já estão recortadas. Sem aviso, a questão não precisa mais de
 * conferência e pode ser publicada pela importação automática.
 */
export function pendingWarnings(warnings: string[], figuresDone: boolean): string[] {
  return warnings.filter((w) => !(figuresDone && FIGURE_WARNING.test(w)));
}

/**
 * Marcadores [Figura N] que sobraram no texto sem figura registrada na leitura
 * (texto de apoio repetido em várias questões, por exemplo). Viram figura
 * pendente, sem caixa, para a equipe recortar: senão a publicação barra sem
 * a tela saber por quê.
 */
export function orphanFigureMarkers(texts: string[], known: number[]): number[] {
  const found = new Set<number>();
  for (const text of texts) for (const m of text.matchAll(/\[(?:figura|imagem|gráfico|grafico)\s*(\d+)\]/gi)) found.add(Number(m[1]));
  return [...found].filter((n) => !known.includes(n)).sort((a, b) => a - b);
}
