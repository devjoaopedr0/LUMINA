/**
 * Captura Inteligente (docs/CAPTURA_INTELIGENTE.md): o pedido ao modelo de
 * visão e a validação do que ele devolve. Funções puras, sem banco.
 *
 * Regras do pedido (repetidas no prompt e conferidas aqui):
 * 1. Transcrever como está: não resolver, não corrigir, não completar.
 * 2. O que não dá para ler vira [ilegível] e entra em `trechos_ilegiveis`.
 * 3. A resposta correta nunca é pedida nem aceita: a leitura não traz gabarito.
 * 4. Figuras, gráficos, tabelas e mapas são listados; tabela vira tabela em
 *    Markdown, fórmula vira LaTeX entre $…$. A foto original fica guardada.
 * 5. O modelo diz o que leu e o que deduziu (`inferidos`).
 *
 * O JSON do modelo nunca é usado direto: `parseCaptureReading` confere tipo
 * a tipo e recusa o que estiver fora do formato (CaptureSchemaError).
 */
import { QuestionDifficulty, QuestionType } from '@prisma/client';
import { extractJson } from '../../essay-correction/grading/essay-grader';

export const CAPTURE_PROMPT_VERSION = 'captura-v1';
export const MAX_CAPTURE_PAGES = 6;

export const CAPTURE_AREAS = ['Linguagens', 'Matemática', 'Ciências da Natureza', 'Ciências Humanas', 'Redação'] as const;

const TYPE_FROM_MODEL: Record<string, QuestionType> = {
  MULTIPLA_ESCOLHA: QuestionType.MULTIPLE_CHOICE,
  VERDADEIRO_FALSO: QuestionType.TRUE_FALSE,
  SOMATORIO: QuestionType.SUMMATION,
  NUMERICA: QuestionType.NUMERIC,
  RESPOSTA_CURTA: QuestionType.SHORT_TEXT,
  DISCURSIVA: QuestionType.DISCURSIVE,
  REDACAO: QuestionType.ESSAY,
  SUBITENS: QuestionType.COMPOSITE,
};

const VISUAL_KINDS = ['IMAGEM', 'GRAFICO', 'TABELA', 'DIAGRAMA', 'MAPA', 'ILUSTRACAO', 'FORMULA'] as const;
export type CaptureVisualKind = (typeof VISUAL_KINDS)[number];

/** Campos que o modelo pode marcar como deduzidos (não lidos na imagem). */
const INFERABLE = ['tipo', 'numero_original', 'area', 'disciplina', 'assunto', 'subassunto', 'dificuldade'] as const;

export const CAPTURE_SYSTEM = `Você transcreve questões de provas, livros, apostilas e atividades a partir de fotos. As fotos são páginas da MESMA questão, na ordem.
Regras obrigatórias:
- Transcreva o enunciado, os textos de apoio e as alternativas EXATAMENTE como estão: não resolva, não corrija, não resuma, não reescreva e não complete trechos.
- Nunca indique qual alternativa é a correta e nunca escreva a resolução.
- Trecho que não dá para ler vira [ilegível] no texto e é copiado (com o que houver em volta) em "trechos_ilegiveis". Nunca invente.
- Alternativa cortada ou incompleta: transcreva só o que aparece e marque "completa": false.
- Fórmulas e expressões em LaTeX entre $...$ (ex.: $\\frac{a}{b}$, $x^{2}$, $\\sqrt{3}$, $6{,}02 \\times 10^{23}$, matrizes com \\begin{pmatrix}). Use \\\\ para quebrar linha dentro de matriz.
- Tabela vira tabela em Markdown (| a | b |, linha | --- | --- |).
- Imagem, gráfico, diagrama, mapa ou ilustração entra em "elementos_visuais" com a página, uma descrição fiel (só valores legíveis) e "necessario": true se a questão depende dela. No enunciado, marque o lugar com [Figura N].
- Se houver mais de uma questão, transcreva só a primeira completa e avise em "observacoes".
- Em "inferidos", liste os campos que você deduziu em vez de ler na imagem.
Responda APENAS com JSON válido.`;

export const CAPTURE_PROMPT = `Formato:
{"legivel": true,
 "motivo": null,
 "numero_original": "número impresso da questão ou null",
 "tipo": "MULTIPLA_ESCOLHA | VERDADEIRO_FALSO | SOMATORIO | NUMERICA | RESPOSTA_CURTA | DISCURSIVA | REDACAO | SUBITENS",
 "textos_apoio": [{"texto": "...", "fonte": "referência impressa ou null"}],
 "enunciado": "comando da questão, parágrafos separados por \\n",
 "instrucoes": "instruções complementares ou null",
 "alternativas": [{"letra": "A", "texto": "...", "completa": true}],
 "proposicoes": [{"rotulo": "01", "texto": "..."}],
 "subitens": [{"rotulo": "a", "enunciado": "..."}],
 "elementos_visuais": [{"tipo": "${VISUAL_KINDS.join(' | ')}", "pagina": 1, "descricao": "...", "necessario": true, "transcrito": false}],
 "trechos_ilegiveis": ["..."],
 "classificacao": {"area": "uma de: ${CAPTURE_AREAS.join(', ')}", "disciplina": "...", "assunto": "...", "subassunto": "... ou null", "dificuldade": "FACIL | MEDIA | DIFICIL"},
 "inferidos": ["campos deduzidos, entre: ${INFERABLE.join(', ')}"],
 "confianca": 0.0,
 "observacoes": "problemas das fotos (borrão, corte, reflexo) ou null"}
"proposicoes" é para verdadeiro/falso e somatório; "subitens" para questões com itens a), b)...; "transcrito": true quando a tabela ou fórmula já está no texto.
"confianca" (0 a 1) é sua estimativa de que a transcrição está fiel. Sem questão legível nas fotos: {"legivel": false, "motivo": "..."}.`;

export interface CaptureReading {
  readable: true;
  originalNumber: string | null;
  type: QuestionType;
  supportTexts: { text: string; source: string | null }[];
  stem: string;
  instructions: string | null;
  alternatives: { label: string; text: string; complete: boolean }[];
  propositions: { label: string; text: string }[];
  parts: { label: string; stem: string }[];
  visuals: { kind: CaptureVisualKind; page: number; description: string; required: boolean; transcribed: boolean }[];
  illegible: string[];
  classification: { area: string | null; subject: string | null; topic: string | null; subtopic: string | null; difficulty: QuestionDifficulty | null };
  /** Campos deduzidos pelo modelo, não lidos na imagem. */
  inferred: string[];
  /** Confiança ajustada (0–1): cai com trechos ilegíveis e alternativas incompletas. */
  confidence: number;
  /** Avisos para o aluno conferir, em linguagem simples. */
  warnings: string[];
  /** Leitura boa o bastante para seguir sem atenção especial? */
  needsReview: boolean;
}

/** Fotos sem questão legível: o aluno tenta outras fotos. */
export class CaptureNotReadableError extends Error {}
/** Resposta fora do formato: conta como falha do provedor (pode tentar de novo). */
export class CaptureSchemaError extends Error {}

const ILLEGIBLE = /\[ileg[ií]vel\]/gi;

function fail(field: string): never {
  throw new CaptureSchemaError(`A leitura veio fora do formato esperado (${field}).`);
}

/** Texto opcional: ausente ou null vira ''. Tipo errado é erro de formato. */
function str(value: unknown, field: string, max: number): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value !== 'string') fail(field);
  return value.replace(/\r\n?/g, '\n').trim().slice(0, max);
}

function list(value: unknown, field: string, max: number): unknown[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) fail(field);
  return value.slice(0, max);
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) fail(field);
  return value as Record<string, unknown>;
}

function bool(value: unknown, field: string, fallback: boolean): boolean {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'boolean') fail(field);
  return value;
}

const countIllegible = (text: string) => text.match(ILLEGIBLE)?.length ?? 0;

/**
 * Confere e normaliza a resposta do modelo. `pages` limita a página citada
 * nos elementos visuais. Lança CaptureNotReadableError ou CaptureSchemaError.
 */
export function parseCaptureReading(raw: string, pages: number): CaptureReading {
  let parsed: unknown;
  try {
    parsed = extractJson(raw);
  } catch {
    throw new CaptureSchemaError('A leitura devolveu uma resposta que não é JSON.');
  }
  const data = record(parsed, 'raiz');
  const notes = str(data.observacoes, 'observacoes', 400);
  const legible = bool(data.legivel, 'legivel', true);
  // Cabeçalho da prova ("QUESTÃO 97 –") não faz parte do enunciado.
  const stem = str(data.enunciado, 'enunciado', 12000).replace(/^quest[ãa]o\s*\d+\s*[-–—:.]?\s*/i, '').trim();
  if (!legible || stem.length < 10) {
    const reason = str(data.motivo, 'motivo', 300) || notes;
    throw new CaptureNotReadableError(
      reason
        ? `Não deu para reconhecer a questão nas fotos: ${reason}`
        : 'Não deu para reconhecer a questão nas fotos. Tente fotos mais nítidas, de frente, com boa luz e a questão inteira.',
    );
  }

  const rawType = str(data.tipo, 'tipo', 30).toUpperCase();
  const typeKnown = Boolean(TYPE_FROM_MODEL[rawType]);

  const supportTexts = list(data.textos_apoio, 'textos_apoio', 8)
    .map((item, i) => {
      const entry = record(item, `textos_apoio[${i}]`);
      return { text: str(entry.texto, `textos_apoio[${i}].texto`, 8000), source: str(entry.fonte, `textos_apoio[${i}].fonte`, 300) || null };
    })
    .filter((t) => t.text);

  const usedLabels = new Set<string>();
  const alternatives = list(data.alternativas, 'alternativas', 8)
    .map((item, i) => {
      const entry = record(item, `alternativas[${i}]`);
      const label = str(entry.letra, `alternativas[${i}].letra`, 3).toUpperCase().replace(/[^A-Z]/g, '') || String.fromCharCode(65 + i);
      return { label, text: str(entry.texto, `alternativas[${i}].texto`, 3000), complete: bool(entry.completa, `alternativas[${i}].completa`, true) };
    })
    .filter((a) => a.text && !usedLabels.has(a.label) && usedLabels.add(a.label));

  const propositions = list(data.proposicoes, 'proposicoes', 10)
    .map((item, i) => {
      const entry = record(item, `proposicoes[${i}]`);
      return { label: str(entry.rotulo, `proposicoes[${i}].rotulo`, 6) || String(i + 1), text: str(entry.texto, `proposicoes[${i}].texto`, 2000) };
    })
    .filter((p) => p.text);

  const parts = list(data.subitens, 'subitens', 12)
    .map((item, i) => {
      const entry = record(item, `subitens[${i}]`);
      const label = str(entry.rotulo, `subitens[${i}].rotulo`, 10).toLowerCase().replace(/[^a-z0-9]/g, '') || String.fromCharCode(97 + i);
      return { label, stem: str(entry.enunciado, `subitens[${i}].enunciado`, 6000) };
    })
    .filter((p) => p.stem);

  const visuals = list(data.elementos_visuais, 'elementos_visuais', 12).map((item, i) => {
    const entry = record(item, `elementos_visuais[${i}]`);
    const kindRaw = str(entry.tipo, `elementos_visuais[${i}].tipo`, 20).toUpperCase().replace(/[ÁÀ]/g, 'A').replace(/[Ç]/g, 'C');
    const kind = (VISUAL_KINDS as readonly string[]).includes(kindRaw) ? (kindRaw as CaptureVisualKind) : 'IMAGEM';
    const pageRaw = typeof entry.pagina === 'number' && Number.isInteger(entry.pagina) ? entry.pagina : 1;
    return {
      kind,
      page: Math.min(Math.max(1, pageRaw), Math.max(1, pages)),
      description: str(entry.descricao, `elementos_visuais[${i}].descricao`, 800),
      required: bool(entry.necessario, `elementos_visuais[${i}].necessario`, true),
      transcribed: bool(entry.transcrito, `elementos_visuais[${i}].transcrito`, false),
    };
  });

  const illegibleListed = list(data.trechos_ilegiveis, 'trechos_ilegiveis', 20).map((item, i) => str(item, `trechos_ilegiveis[${i}]`, 300)).filter(Boolean);

  const c = record(data.classificacao, 'classificacao');
  const difficultyRaw = str(c.dificuldade, 'classificacao.dificuldade', 10).toUpperCase().replace('Í', 'I');
  const area = str(c.area, 'classificacao.area', 60);
  const classification = {
    area: (CAPTURE_AREAS as readonly string[]).find((a) => a.toLowerCase() === area.toLowerCase()) ?? null,
    subject: str(c.disciplina, 'classificacao.disciplina', 80) || null,
    topic: str(c.assunto, 'classificacao.assunto', 120) || null,
    subtopic: str(c.subassunto, 'classificacao.subassunto', 120) || null,
    difficulty: (Object.values(QuestionDifficulty) as string[]).includes(difficultyRaw) ? (difficultyRaw as QuestionDifficulty) : null,
  };

  const inferred = new Set(
    list(data.inferidos, 'inferidos', 10)
      .map((item, i) => str(item, `inferidos[${i}]`, 30).toLowerCase())
      .filter((f) => (INFERABLE as readonly string[]).includes(f)),
  );
  // Classificação e dificuldade nunca estão impressas: sempre são deduzidas.
  for (const field of ['area', 'disciplina', 'assunto', 'subassunto', 'dificuldade']) inferred.add(field);

  // Tipo: o do modelo, ou deduzido do que foi lido.
  let type = typeKnown ? TYPE_FROM_MODEL[rawType] : null;
  if (!type) {
    inferred.add('tipo');
    type = parts.length ? QuestionType.COMPOSITE : alternatives.length >= 2 ? QuestionType.MULTIPLE_CHOICE : propositions.length ? QuestionType.TRUE_FALSE : QuestionType.DISCURSIVE;
  }

  const allText = [stem, ...supportTexts.map((t) => t.text), ...alternatives.map((a) => a.text), ...propositions.map((p) => p.text), ...parts.map((p) => p.stem)];
  const illegibleCount = Math.max(illegibleListed.length, allText.reduce((sum, t) => sum + countIllegible(t), 0));
  const incomplete = alternatives.filter((a) => !a.complete).length;
  const missingVisuals = visuals.filter((v) => v.required && !v.transcribed).length;
  const rawConfidence = typeof data.confianca === 'number' && Number.isFinite(data.confianca) ? Math.min(1, Math.max(0, data.confianca)) : 0.5;
  const confidence = Math.max(0, Math.round((rawConfidence - illegibleCount * 0.05 - incomplete * 0.05) * 100) / 100);

  const warnings: string[] = [];
  if (type === QuestionType.MULTIPLE_CHOICE && alternatives.length < 2) warnings.push('Não encontramos as alternativas: confira se a foto mostra a questão inteira ou digite as alternativas.');
  if (type === QuestionType.MULTIPLE_CHOICE && alternatives.length >= 2 && alternatives.length < 4) warnings.push(`Encontramos ${alternatives.length} alternativas: confira se alguma ficou de fora.`);
  if (incomplete) warnings.push(`${incomplete} alternativa(s) parecem cortadas. Complete com o texto da prova, sem adivinhar.`);
  if (illegibleCount) warnings.push(`${illegibleCount} trecho(s) ficaram como [ilegível]: corrija olhando a foto.`);
  if (missingVisuals) warnings.push(`A questão depende de ${missingVisuals} imagem(ns). Recorte a figura da foto para ela aparecer na questão.`);
  if (confidence < 0.7) warnings.push('O reconhecimento não ficou seguro: compare o texto com a foto antes de salvar.');
  if (notes) warnings.push(`Observação do reconhecimento: ${notes}`);

  return {
    readable: true,
    originalNumber: str(data.numero_original, 'numero_original', 12).replace(/^quest[ãa]o\s*/i, '') || null,
    type,
    supportTexts,
    stem,
    instructions: str(data.instrucoes, 'instrucoes', 2000) || null,
    alternatives,
    propositions,
    parts,
    visuals,
    illegible: illegibleListed,
    classification,
    inferred: [...inferred],
    confidence,
    warnings,
    needsReview: confidence < 0.7 || illegibleCount > 0 || incomplete > 0 || missingVisuals > 0,
  };
}

/**
 * Texto do enunciado para o editor: textos de apoio (com a fonte), depois o
 * comando e as instruções, no Markdown que o app já mostra.
 */
export function stemMarkdown(reading: Pick<CaptureReading, 'supportTexts' | 'stem' | 'instructions'>): string {
  const support = reading.supportTexts.map((t) => (t.source ? `${t.text}\n\n_${t.source}_` : t.text));
  return [...support, reading.stem, ...(reading.instructions ? [`_${reading.instructions}_`] : [])].join('\n\n');
}
