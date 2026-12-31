import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { companionLight, subjectArea } from '../src/lib/companion.ts';
import { canAccessPath } from '../src/lib/navigation.ts';
import * as app from '../src/lib/preferences.ts';

const { DEFAULT_PREFERENCES, isDark, moveItem, readPreferences, toggleFavorite, usesAppearance, visibleBlocks } = app;

// Dado ausente, estranho ou antigo vira padrão, sem quebrar.
for (const raw of [null, undefined, 'x', 3, [], { theme: 'NEON', favorites: 'a', blockOrder: 1, companion: 'LUA' }]) assert.deepEqual(readPreferences(raw), DEFAULT_PREFERENCES);
const saved = readPreferences({ theme: 'DARK', favorites: ['/app/metas', '/app/metas', '/app/redacoes/modelos', 'https://x.com', 4], blockOrder: ['RECENTES', 'SUMIU', 'HOJE'], hiddenBlocks: ['RESUMO'], companion: { kind: 'LUA', name: ' Nina ' } });
assert.equal(saved.theme, 'DARK');
assert.deepEqual(saved.favorites, ['/app/metas']);
assert.deepEqual(saved.blockOrder.slice(0, 2), ['RECENTES', 'HOJE']);
assert.equal(saved.blockOrder.length, app.DASHBOARD_BLOCKS.length);
assert.equal(visibleBlocks(saved).includes('RESUMO'), false);
assert.deepEqual(saved.companion, { kind: 'LUA', name: 'Nina' });
assert.equal(readPreferences({ companion: { kind: 'LUA', name: '  ' } }).companion, null);

// Favoritas e ordem.
assert.deepEqual(toggleFavorite(['/app/a'], '/app/b'), ['/app/a', '/app/b']);
assert.deepEqual(toggleFavorite(['/app/a', '/app/b'], '/app/a'), ['/app/b']);
const cheia = Array.from({ length: app.MAX_FAVORITES }, (_, i) => `/app/${i}`);
assert.equal(toggleFavorite(cheia, '/app/z'), cheia);
assert.deepEqual(moveItem(['a', 'b', 'c'], 'c', -1), ['a', 'c', 'b']);
assert.deepEqual(moveItem(['a', 'b'], 'a', -1), ['a', 'b']);

// Tema: automático segue o aparelho; login e folhas de impressão ficam claros.
assert.equal(isDark('SYSTEM', true), true);
assert.equal(isDark('SYSTEM', false), false);
assert.equal(isDark('LIGHT', true), false);
assert.equal(usesAppearance('/app'), true);
assert.equal(usesAppearance('/login'), false);
assert.equal(usesAppearance('/app/gabarito-scanner'), true);
assert.equal(usesAppearance('/app/gabarito-scanner/imprimir/1'), false);
assert.equal(usesAppearance('/app/gabarito-inteligente/1/cartao'), false);
for (const type of ['STUDENT_INDEPENDENT', 'TEACHER', 'COORDINATOR', 'ADMIN'] as const) assert.equal(canAccessPath('/app/minha-lumina', type), true);

// Personagem: a luz vem do domínio e some quando o assunto pede reforço.
assert.equal(subjectArea('Língua Portuguesa'), 'LINGUAGENS');
assert.equal(subjectArea('Física'), 'NATUREZA');
assert.equal(subjectArea('Redação'), null);
const topicos = (subject: string, status: 'DOMINADO' | 'PRATICANDO' | 'APRENDENDO' | 'PRECISA_REFORCO', n: number) => Array.from({ length: n }, () => ({ subject, status }));
assert.deepEqual([companionLight([]).stage, companionLight([]).missing, companionLight([]).progress], [0, 2, 0]);
const luz = companionLight([...topicos('Matemática', 'DOMINADO', 2), ...topicos('História', 'PRATICANDO', 2), ...topicos('Física', 'PRECISA_REFORCO', 3), ...topicos('Química', 'APRENDENDO', 1)]);
assert.equal(luz.points, 6);
assert.deepEqual([luz.stage, luz.missing, luz.progress], [1, 4, 50]);
assert.deepEqual([luz.areas.MATEMATICA.level, luz.areas.HUMANAS.level, luz.areas.NATUREZA.level], [2, 1, 0]);
const cheio = companionLight(topicos('Biologia', 'DOMINADO', 40));
assert.deepEqual([cheio.stage, cheio.missing, cheio.progress], [4, null, 100]);

// As opções do app e da API são as mesmas.
const api = readFileSync(new URL('../../lumina-backend/src/users/preferences.ts', import.meta.url), 'utf8');
for (const name of ['THEMES', 'ACCENTS', 'TEXT_SIZES', 'DASHBOARD_BLOCKS', 'COMPANIONS'] as const) {
  const list = [...(new RegExp(`${name} = \\[([^\\]]*)\\]`).exec(api)?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1]);
  assert.deepEqual(list, [...app[name]], name);
}
for (const name of ['MAX_FAVORITES', 'MAX_COMPANION_NAME'] as const) assert.match(api, new RegExp(`${name} = ${app[name]};`));

// Toda cor clara do Tailwind usada nas telas precisa da versão escura em index.css.
const src = new URL('../src/', import.meta.url);
const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && statSync(new URL(f.replaceAll('\\', '/'), src)).isFile());
const css = readFileSync(new URL('index.css', src), 'utf8');
const missing = new Set<string>();
for (const file of files) {
  for (const [, color, tone] of readFileSync(new URL(file.replaceAll('\\', '/'), src), 'utf8').matchAll(/\b(?:bg|text|border|ring|divide)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(50|100|200|300|700|800|900|950)\b/g)) {
    if (!css.includes(`--color-${color}-${tone}: color-mix`)) missing.add(`${color}-${tone} (${file})`);
  }
}
assert.deepEqual([...missing], [], 'cor sem versão escura');

console.log('minha-lumina: ok');
