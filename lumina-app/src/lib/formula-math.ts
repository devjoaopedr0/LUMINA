/**
 * Fórmula digitada pelo aluno → LaTeX para desenhar com o KaTeX.
 *
 * O caderno aceita LaTeX ou texto comum ("x = (-b ± √Δ) / 2a"). LaTeX passa
 * direto; o texto comum é convertido aqui. Regra principal: o desenho nunca
 * pode mudar o sentido do que foi escrito. Quando a fração é ambígua
 * ("1/2mv²" é ½·mv² ou 1/(2mv²)?), a barra fica como foi digitada; quando o
 * texto tem algo desconhecido, devolvemos null e a tela mostra o texto cru.
 */

const SUP: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-', 'ⁿ': 'n', 'ˣ': 'x' };
const SUB: Record<string, string> = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '₊': '+', '₋': '-', 'ₙ': 'n', 'ₓ': 'x', 'ₐ': 'a', 'ₑ': 'e', 'ₘ': 'm', 'ₚ': 'p', 'ₜ': 't', 'ᵢ': 'i', 'ⱼ': 'j' };
const OPERATORS: Record<string, string> = {
  '=': '=', '+': '+', '-': '-', '−': '-', '–': '-', '±': '\\pm ', '≠': '\\neq ', '≤': '\\leq ', '≥': '\\geq ', '<': '<', '>': '>', '≈': '\\approx ',
  '→': '\\to ', '⇒': '\\Rightarrow ', '∝': '\\propto ', ',': ',\\; ', ';': ';\\; ', ':': '\\colon ',
};
const DIGRAPHS: Record<string, string> = { '<=': '\\leq ', '>=': '\\geq ', '!=': '\\neq ', '->': '\\to ' };
const FUNCTIONS: Record<string, string> = {
  log: '\\log ', ln: '\\ln ', cos: '\\cos ', tan: '\\tan ', sin: '\\sin ', sec: '\\sec ',
  sen: '\\operatorname{sen} ', tg: '\\operatorname{tg} ', cotg: '\\operatorname{cotg} ', cossec: '\\operatorname{cossec} ',
};
const CONNECTIVES = new Set(['com', 'se', 'para', 'onde', 'ou', 'em', 'de', 'do', 'da', 'por']);
const CLOSE: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
const ATOM_STARTS = ['num', 'var', 'fn', 'text', 'root', 'open'];

type Kind = 'num' | 'var' | 'fn' | 'text' | 'op' | 'mul' | 'div' | 'sup' | 'sub' | 'script' | 'root' | 'open' | 'close' | 'post';
/** `space`: havia espaço antes do símbolo (decide o alcance de uma divisão). */
interface Token { t: Kind; v: string; space: boolean }
/** `bare`: o conteúdo sem os parênteses, quando o trecho inteiro é um grupo só. */
interface Node { tex: string; bare?: string }
interface Factor extends Node { size: number; hasFunction: boolean }

class Unsupported extends Error {}

export const isLatex = (input: string): boolean => /\\[a-zA-Z,;!]|\$/.test(input);

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let space = false;
  const push = (t: Kind, v: string) => {
    tokens.push({ t, v, space });
    space = false;
  };

  while (i < input.length) {
    const rest = input.slice(i);
    const c = rest[0];
    if (/\s/.test(c)) {
      space = true;
      i += 1;
      continue;
    }
    const digraph = DIGRAPHS[rest.slice(0, 2)];
    if (digraph) {
      push('op', digraph);
      i += 2;
      continue;
    }
    // Número no formato brasileiro: 1.000 e 0,082 (vírgula sem espaço depois).
    const num = /^\d+(?:\.\d+)*(?:,\d+)?/.exec(rest)?.[0];
    if (num) {
      push('num', num.replace(',', '{,}'));
      i += num.length;
      continue;
    }
    const word = /^[A-Za-zÀ-ÖØ-öø-ÿ]+/.exec(rest)?.[0];
    if (word) {
      const prev = tokens.at(-1);
      const inScript = prev?.t === 'sup' || prev?.t === 'sub';
      const isText = inScript ? word.length > 1 : word.length >= 4 || CONNECTIVES.has(word) || /[À-ÿ]/.test(word);
      if (!inScript && FUNCTIONS[word.toLowerCase()]) push('fn', FUNCTIONS[word.toLowerCase()]);
      else if (isText && prev?.t === 'text' && space) {
        prev.v += ` ${word}`;
        space = false;
      } else push(isText ? 'text' : 'var', word);
      i += word.length;
      continue;
    }
    if (SUP[c] || SUB[c]) {
      const map = SUP[c] ? SUP : SUB;
      let v = '';
      while (i < input.length && map[input[i]]) v += map[input[i++]];
      push('script', `${map === SUP ? '^' : '_'}{${v}}`);
      continue;
    }
    if (/[Α-Ωα-ωϕϵ∞]/.test(c)) push('var', c);
    else if (c === 'µ') push('var', 'μ');
    else if (c === '…') push('var', '\\ldots ');
    else if ('·*×⋅'.includes(c)) push('mul', c === '×' ? '\\times ' : '\\cdot ');
    else if (c === '/' || c === '÷') push('div', '/');
    else if (c === '^') push('sup', c);
    else if (c === '_') push('sub', c);
    else if (c === '√') push('root', c);
    else if (CLOSE[c]) push('open', c);
    else if (Object.values(CLOSE).includes(c)) push('close', c);
    else if (c === '!') push('post', '!');
    else if (c === '%') push('post', '\\%');
    else if (c === '°') push('post', '^{\\circ}');
    else if (OPERATORS[c]) push('op', OPERATORS[c]);
    else throw new Unsupported(c);
    i += 1;
  }
  return tokens;
}

class Parser {
  private pos = 0;
  private readonly tokens: Token[];

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  all(): string {
    const tex = this.expression();
    if (this.peek()) throw new Unsupported('sobra');
    return tex;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private next(): Token {
    const token = this.tokens[this.pos];
    if (!token) throw new Unsupported('fim');
    this.pos += 1;
    return token;
  }

  private expression(): string {
    let out = '';
    for (let token = this.peek(); token && token.t !== 'close'; token = this.peek()) {
      out += token.t === 'op' ? this.next().v : this.term();
    }
    if (!out) throw new Unsupported('vazio');
    return out;
  }

  /** Produtos e divisões, da esquerda para a direita. */
  private term(): string {
    const first = this.factor();
    let left: Node = first;
    let hasFunction = first.hasFunction;
    for (let token = this.peek(); token; token = this.peek()) {
      if (token.t === 'mul') {
        this.next();
        const right = this.signed();
        hasFunction ||= right.hasFunction;
        left = { tex: left.tex + token.v + right.tex };
      } else if (token.t === 'div') {
        this.next();
        const loose = token.space && !!this.peek()?.space;
        const right = this.signed();
        // "sen x / 2" e "1/2mv²" têm duas leituras: mantém a barra digitada.
        const ambiguous = hasFunction || (right.size > 1 && !loose);
        left = { tex: ambiguous ? `${left.tex}/${right.tex}` : `\\frac{${left.bare ?? left.tex}}{${right.bare ?? right.tex}}` };
        hasFunction ||= right.hasFunction;
      } else if (ATOM_STARTS.includes(token.t)) {
        const right = this.factor();
        hasFunction ||= right.hasFunction;
        left = { tex: `${left.tex}\\,${right.tex}` };
      } else break;
    }
    return left.tex;
  }

  /** Operando depois de · ou /, que pode ter sinal ("2 · -3"). */
  private signed(): Factor {
    const token = this.peek();
    if (token?.t !== 'op' || (token.v !== '-' && token.v !== '+')) return this.factor();
    this.next();
    const right = this.factor();
    return { ...right, tex: `{${token.v}}${right.tex}`, bare: undefined };
  }

  /** Átomos colados, sem espaço entre eles: "2a", "4ac", "mv²". */
  private factor(): Factor {
    const first = this.peek();
    let hasFunction = first?.t === 'fn';
    let size = first?.t === 'var' && first.v.length > 1 && /^[A-Za-z]+$/.test(first.v) ? 2 : 1;
    let node = this.atom();
    for (let token = this.peek(); token && ATOM_STARTS.includes(token.t) && !token.space; token = this.peek()) {
      hasFunction ||= token.t === 'fn';
      node = { tex: node.tex + this.atom().tex };
      size += 1;
    }
    return { ...node, size, hasFunction };
  }

  private atom(): Node {
    const token = this.next();
    let node: Node;
    if (token.t === 'num' || token.t === 'var' || token.t === 'fn') {
      node = { tex: token.v };
    } else if (token.t === 'text') {
      node = { tex: `\\text{${token.v}}` };
    } else if (token.t === 'root') {
      const inner = this.atom();
      return { tex: `\\sqrt{${inner.bare ?? inner.tex}}` };
    } else if (token.t === 'open') {
      const inner = this.expression();
      if (this.next().v !== CLOSE[token.v]) throw new Unsupported(token.v);
      const [l, r] = token.v === '{' ? ['\\{', '\\}'] : [token.v, CLOSE[token.v]];
      // Só parênteses são agrupamento da fração; [H⁺] é concentração e fica.
      node = { tex: `\\left${l}${inner}\\right${r}`, bare: token.v === '(' ? inner : undefined };
    } else {
      throw new Unsupported(token.v);
    }

    for (let mark = this.peek(); mark; mark = this.peek()) {
      if (mark.t === 'script' || mark.t === 'post') {
        this.next();
        node = { tex: node.tex + mark.v };
      } else if (mark.t === 'sup' || mark.t === 'sub') {
        this.next();
        node = { tex: `${node.tex}${mark.t === 'sup' ? '^' : '_'}{${this.script()}}` };
      } else break;
    }
    return node;
  }

  /** Expoente ou índice: "^2", "^-1", "^(n - 1)", "^{n-1}", "_0". */
  private script(): string {
    const token = this.next();
    if (token.t === 'op' && (token.v === '-' || token.v === '+')) return token.v + this.script();
    if (token.t === 'num' || token.t === 'var') return token.v;
    if (token.t === 'text') return `\\text{${token.v}}`;
    if (token.t === 'open' && token.v !== '[') {
      const inner = this.expression();
      if (this.next().v !== CLOSE[token.v]) throw new Unsupported(token.v);
      return inner;
    }
    throw new Unsupported(token.v);
  }
}

/**
 * "x = 1 e y = 2": o "e" liga duas igualdades, não é a constante de Euler.
 * Solto entre dois termos sem uma igualdade depois ("2 e x"), não dá para saber.
 */
function lineToTex(line: string): string {
  const parts = line.split(/\s+e\s+(?=[^\s=+\-·*/]+\s*=)/);
  return parts
    .map((part) => {
      if (/[^\s=+\-−±·*×/,;(]\s+e\s+[^\s=+\-−±·*×/,;)^]/.test(part)) throw new Unsupported('e');
      return new Parser(tokenize(part)).all();
    })
    .join('\\text{ e }');
}

/** O LaTeX da fórmula, ou null quando é melhor mostrar o texto como foi digitado. */
export function formulaToTex(input: string): string | null {
  const text = input.trim();
  if (!text || text.length > 2000) return null;
  if (isLatex(text)) return text.replace(/^(\${1,2})([\s\S]*)\1$/, '$2').trim() || null;
  try {
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    const tex = lines.map(lineToTex);
    return tex.length > 1 ? `\\begin{gathered}${tex.join(' \\\\ ')}\\end{gathered}` : tex[0];
  } catch (error) {
    if (error instanceof Unsupported) return null;
    throw error;
  }
}
