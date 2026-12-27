/**
 * Pontos fortes e problemas tirados da "checagem" do prompt v6.
 *
 * O v6 trocou "pontos_fortes" e "problemas" pela checagem dos critérios da
 * cartilha. Pedir os dois de novo mudaria o prompt e invalidaria a calibração
 * medida com ele; por isso o comentário sai do que o modelo já respondeu.
 * Só entra trecho que está mesmo na redação.
 */
import { CompetencyId } from '../knowledge';

const ARROW = /\s*(?:→|->)\s*/;
const QUOTED = /["“'‘]([^"”'’“‘]{2,})["”'’]/g;
const MAX_ITEMS = 5;

const ELEMENTS: { key: string; name: string; missing: string }[] = [
  { key: 'agente', name: 'Agente', missing: 'Falta o agente: quem vai executar a proposta.' },
  { key: 'acao', name: 'Ação', missing: 'Falta a ação: o que deve ser feito.' },
  { key: 'modo_meio', name: 'Modo ou meio', missing: 'Falta o modo ou meio: como a ação será feita.' },
  { key: 'finalidade', name: 'Finalidade', missing: 'Falta a finalidade: para que serve a ação.' },
  { key: 'detalhamento', name: 'Detalhamento', missing: 'Falta o detalhamento de um dos elementos da proposta.' },
];

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0) : []);
/** Tira as aspas que envolvem o texto todo; as de dentro ficam. */
const unquote = (text: string) => text.trim().replace(/^["“'‘]([\s\S]*)["”'’]$/, '$1').trim();
/** Cita entre aspas duplas; as que já estavam no trecho viram simples. */
const cite = (text: string) => `“${text.replace(/“/g, '‘').replace(/”/g, '’').replace(/"/g, "'")}”`;
/** Item listado como desvio que o próprio modelo diz não ser. */
const NOT_A_PROBLEM = /^(sem (desvio|erro|problema|inadequa)|nenhum|corret[oa]|adequad[oa]|aceit)/i;

/** Separa "trecho → comentário"; null quando não há as duas partes. */
function pair(item: string): [string, string] | null {
  const at = ARROW.exec(item);
  if (!at) return null;
  const left = unquote(item.slice(0, at.index));
  const right = item.slice(at.index + at[0].length).trim();
  return left && right ? [left, right] : null;
}

/**
 * O modelo às vezes fecha as aspas antes da seta: `["trecho" -> tipo]`, que
 * não é JSON. Refaz o item como uma string só. Use depois que o JSON falhar.
 */
export function repairArrowItems(json: string): string {
  return json.replace(/"((?:[^"\\]|\\.)*)"\s*(?:→|->)\s*"?([^"[\]{}]*?)"?\s*(?=,\s*"|\])/g, '"$1 → $2"');
}

export function checklistFeedback(competency: CompetencyId, checklist: unknown, inEssay: (quote: string) => boolean): { strengths: string[]; problems: string[] } {
  const data = (checklist && typeof checklist === 'object' ? checklist : {}) as Record<string, unknown>;
  const strengths: string[] = [];
  const problems: string[] = [];
  /** "trecho → problema", só com trecho que existe na redação. */
  const quotedProblems = (value: unknown) => {
    for (const item of strings(value)) {
      const parts = pair(item);
      if (parts && inEssay(parts[0]) && !NOT_A_PROBLEM.test(parts[1])) problems.push(`${cite(parts[0])}: ${parts[1]}`);
    }
  };

  if (competency === 'C1') {
    if (data.estrutura_sintatica === 'boa') strengths.push('Períodos bem estruturados.');
    if (data.estrutura_sintatica === 'falhas pontuais') problems.push('Falhas pontuais na estrutura dos períodos.');
    if (data.estrutura_sintatica === 'deficitária') problems.push('Estrutura dos períodos deficitária, com frases truncadas ou justapostas.');
    quotedProblems(data.desvios);
  }

  if (competency === 'C2') {
    if (data.recorte === 'completo') strengths.push('O tema foi abordado por completo.');
    if (data.recorte === 'parcial') problems.push('O tema foi abordado só em parte.');
    if (data.recorte === 'tangencia') problems.push('O texto tangencia o tema.');
    if (data.estrutura === 'completa') strengths.push('Estrutura completa: proposição, argumentação e conclusão.');
    if (data.estrutura === 'desproporcional') problems.push('Partes do texto desproporcionais entre si.');
    if (data.estrutura === 'insuficiente') problems.push('Falta uma das partes do texto: proposição, argumentação ou conclusão.');
    if (data.argumentacao === 'previsível') problems.push('Argumentação previsível, apoiada em ideias de senso comum.');
    if (data.argumentacao === 'fraca') problems.push('Argumentação pouco consistente.');
    for (const item of strings(data.repertorio)) {
      const parts = pair(item);
      if (!parts) continue;
      const verdict = parts[1].toLowerCase();
      if (/\bn[ãa]o\b|improdutiv|gen[ée]ric|de bolso/.test(verdict)) problems.push(`Repertório que pode ser mais bem aproveitado: ${parts[0]}.`);
      else if (/\bsim\b/.test(verdict) || (/produtivo/.test(verdict) && !verdict.includes('?'))) strengths.push(`Repertório bem usado: ${parts[0]}.`);
    }
  }

  if (competency === 'C3') {
    if (data.autoria === 'configurada') strengths.push('Autoria: seleção e interpretação próprias das ideias.');
    if (data.autoria === 'não') problems.push('Faltam marcas de autoria: interpretação própria das ideias.');
    for (const item of strings(data.argumentos)) {
      const parts = pair(item);
      if (!parts) continue;
      const verdict = parts[1].toLowerCase();
      if (/afirmado/.test(verdict)) problems.push(`Argumento apenas afirmado, sem fundamentação: ${parts[0]}.`);
      else if (/parcial/.test(verdict)) problems.push(`Argumento desenvolvido só em parte: ${parts[0]}.`);
      else if (/^desenvolvido/.test(verdict)) strengths.push(`Argumento desenvolvido: ${parts[0]}.`);
    }
  }

  if (competency === 'C4') {
    for (const item of strings(data.recursos)) {
      const parts = pair(item);
      if (!parts) continue;
      const quoted = [...parts[1].matchAll(QUOTED)].map((m) => m[1].trim());
      const examples = (quoted.length ? quoted : [unquote(parts[1])]).filter(inEssay);
      if (examples.length) strengths.push(`${parts[0].charAt(0).toUpperCase()}${parts[0].slice(1)}: ${examples.slice(0, 5).map(cite).join(', ')}.`);
    }
    quotedProblems(data.inadequacoes);
  }

  if (competency === 'C5' && data.elementos && typeof data.elementos === 'object') {
    const elements = data.elementos as Record<string, unknown>;
    for (const { key, name, missing } of ELEMENTS) {
      const value = elements[key];
      if (value === null) problems.push(missing);
      else if (typeof value === 'string' && inEssay(unquote(value))) strengths.push(`${name}: ${cite(unquote(value))}.`);
    }
    if (data.articulada_a_discussao === false) problems.push('A proposta não retoma a discussão feita no texto.');
  }

  const tidy = (items: string[]) => [...new Set(items)].slice(0, MAX_ITEMS).map((item) => item.slice(0, 300));
  return { strengths: tidy(strengths), problems: tidy(problems) };
}
