/**
 * Arrumação do enunciado na hora de mostrar, sem mudar o que está no banco.
 *
 * As questões antigas do ENEM vieram do PDF do INEP como um bloco só: texto,
 * referência ("Disponível em: … Acesso em: …") e comando grudados. Algumas
 * vieram com a quebra de linha do PDF no meio da frase, e o itálico de termos
 * estrangeiros virou espaço: "( spike , em inglês)". Funções puras (testáveis
 * sem navegador), usadas antes do parseRichText.
 */

/** Fim da referência: "(adaptado)." ou "Acesso em: 30 nov. 2021." (com ou sem "(adaptado)"). */
const CITATION_END =
  /(Acesso em:?\s*\d{1,2}\s+[a-zç]{3,9}\.?\s+\d{4}(?:\s*\((?:adaptado|fragmento|adaptada)\))?\.?|\((?:adaptado|fragmento|adaptada)\)\.?)[ \t]+(?=[A-ZÀ-Ú])/g;

/** Linha que é estrutura de Markdown (lista, tabela, título, imagem, fórmula): não junta com a anterior. */
const STRUCTURAL_LINE = /^\s*(?:[-*•>#|]|\d+[.)]\s|!\[|\$\$|\\\[)/;

/** Palavra que não termina frase: a linha seguinte é continuação, mesmo começando em maiúscula ("mar de\nCopacabana"). */
const OPEN_ENDING = /(?:^|\s)(?:[aoe]|[ao]s|d[aeo]s?|em|n[ao]s?|aos?|às?|para|por|pel[ao]s?|com|uma?|que|the|of|and|to|el|la|los|las|del|y)$/i;

/** Versos: três linhas ou mais, na maioria curtas. A quebra é do autor, não do PDF. */
function isVerse(lines: string[]): boolean {
  if (lines.length < 3) return false;
  const sizes = lines.map((l) => l.trim().length).sort((a, b) => a - b);
  return sizes[Math.floor(sizes.length / 2)] <= (lines.length < 5 ? 44 : 48);
}

/**
 * - separa a referência do comando da questão (parágrafo novo depois dela);
 * - junta as linhas quebradas pelo PDF no meio da frase, desfazendo a hifenização
 *   (versos e linhas numeradas ficam como estão);
 * - devolve o itálico perdido em "( termo , …)" e "( termo )".
 * Texto já em parágrafos e com Markdown continua igual.
 */
export function tidyStem(stem: string): string {
  if (!stem) return stem;
  let text = stem.replace(/\r\n?/g, '\n');

  // Quebra do PDF no meio da frase: a linha termina sem pontuação e a próxima
  // começa em minúscula. "embala-\ngens" vira "embalagens".
  const lines = text.split('\n');
  const verse: boolean[] = [];
  for (let start = 0; start < lines.length; ) {
    let end = start;
    while (end < lines.length && lines[end].trim()) end++;
    const isPoem = isVerse(lines.slice(start, end));
    for (; start <= end; start++) verse[start] = isPoem;
  }
  const joined: string[] = [];
  for (const [i, line] of lines.entries()) {
    const prev = joined[joined.length - 1];
    const canJoin =
      prev !== undefined &&
      !verse[i] &&
      prev.trim() !== '' &&
      line.trim() !== '' &&
      !STRUCTURAL_LINE.test(prev) &&
      !STRUCTURAL_LINE.test(line) &&
      ((/[\p{L}\d,;-]$/u.test(prev.trimEnd()) && /^\s*[a-zà-ú(]/.test(line)) || (OPEN_ENDING.test(prev.trimEnd()) && /^\s*[A-ZÀ-Ú]/.test(line)));
    if (canJoin) {
      joined[joined.length - 1] = /[a-zà-ú]-$/.test(prev.trimEnd())
        ? prev.trimEnd().slice(0, -1) + line.trimStart()
        : `${prev.trimEnd()} ${line.trimStart()}`;
    } else {
      joined.push(line);
    }
  }
  text = joined.join('\n');

  // Referência seguida do comando, na mesma linha: o comando vira parágrafo.
  text = text.replace(CITATION_END, '$1\n\n');

  // Itálico que o PDF perdeu (só letras, fora de fórmula).
  text = text.replace(/\(\s([A-Za-zÀ-ú][A-Za-zÀ-ú' -]{0,38}[A-Za-zÀ-ú])\s(,|\))/g, (_m, word: string, after: string) => `(*${word}*${after}`);

  return text.replace(/\n{3,}/g, '\n\n');
}

/**
 * Enunciado em uma linha, para listas e resumos (line-clamp): sem imagem,
 * sem cifrões de fórmula e sem marcas de Markdown.
 */
export function stemPreview(stem: string, max = 400): string {
  const text = (stem ?? '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_m, alt: string) => (alt.trim() ? `[${alt.trim()}]` : '[figura]'))
    .replace(/\$\$([\s\S]+?)\$\$/g, '$1')
    .replace(/(?<!R)\$(?!\s)([^$\n]+?)\$/g, '$1')
    .replace(/\\(?:text|mathrm|mathbf)\{([^}]*)\}/g, '$1')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(?<![\w*])\*(?!\s)([^*\n]+?)\*(?![\w*])/g, '$1')
    .replace(/^\s*[#>|]+\s?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
