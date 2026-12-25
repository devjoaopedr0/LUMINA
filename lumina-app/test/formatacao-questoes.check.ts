import assert from 'node:assert/strict';
import { stemPreview, tidyStem } from '../src/lib/question-text.ts';

// ENEM 2024 (bloco único): a referência fica e o comando vira parágrafo.
const enem99 =
  'Essa proteína só existe em coronavírus. Dessa forma, os vírus entram nas células. O que são vacinas? Disponível em: www.cienciaviva.pt. Acesso em: 30 nov. 2021 (adaptado). Nessas vacinas, essa proteína viral induz a';
assert.equal(
  tidyStem(enem99),
  'Essa proteína só existe em coronavírus. Dessa forma, os vírus entram nas células. O que são vacinas? Disponível em: www.cienciaviva.pt. Acesso em: 30 nov. 2021 (adaptado).\n\nNessas vacinas, essa proteína viral induz a',
);
// Sem "(adaptado)" e com referência de livro.
assert.equal(tidyStem('Texto. Acesso em: 5 jan. 2020. Qual é'), 'Texto. Acesso em: 5 jan. 2020.\n\nQual é');
assert.equal(tidyStem('SILVA, J. Livro. São Paulo: Ática, 2010 (fragmento). O autor'), 'SILVA, J. Livro. São Paulo: Ática, 2010 (fragmento).\n\nO autor');

// Itálico perdido.
assert.equal(tidyStem('chamada espícula ( spike , em inglês). Essa'), 'chamada espícula (*spike*, em inglês). Essa');
assert.equal(tidyStem('o termo ( fake news ) aparece'), 'o termo (*fake news*) aparece');
assert.equal(tidyStem('o intervalo ( 2 , 3 ) é'), 'o intervalo ( 2 , 3 ) é'); // número não é itálico

// Quebra do PDF no meio da frase e hifenização.
assert.equal(
  tidyStem('Em uma empresa é comercializado um produto em\nembalagens em formato de cilindro. Use 3 para $\\pi$.\nA medida da aresta'),
  'Em uma empresa é comercializado um produto em embalagens em formato de cilindro. Use 3 para $\\pi$.\nA medida da aresta',
);
assert.equal(tidyStem('as embala-\ngens novas'), 'as embalagens novas');

// Markdown e parágrafos já arrumados não mudam.
const markdown = 'Texto para as questões 65 e 66\n\nO Azul da Prússia ($\\text{CN}^-$) é\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n![Gráfico](asset:0f8fad5b-d9cb-469f-a165-70867728950e)\n\n- item um\n- item dois';
assert.equal(tidyStem(markdown), markdown);
assert.equal(tidyStem(''), '');

// Prévia em uma linha.
assert.equal(stemPreview('Veja ![Gráfico de barras](asset:x) e $\\pi r^2$ com **destaque**.\n\nQual?'), 'Veja [Gráfico de barras] e \\pi r^2 com destaque. Qual?');
assert.equal(stemPreview('Custa R$ 5,00 e R$ 6,00'), 'Custa R$ 5,00 e R$ 6,00');
assert.equal(stemPreview('![](asset:y) Texto'), '[figura] Texto');
assert.equal(stemPreview('a'.repeat(10), 5), 'aaaa…');

// Versos: a quebra é do autor, mesmo com a linha seguinte em minúscula.
const versos = 'I am a child of the Americas,\na light-skinned mestiza of the Caribbean,\nSpanish is in my flesh,\nripples from my tongue, lodges in my hips:\nthe language of garlic and mangoes,\nMORALES, Aurora. The Norton Anthology of Latino Literature. Nova York: Norton, 2011 (fragmento).';
assert.equal(tidyStem(versos), versos);
// Quebra do PDF antes de nome próprio.
assert.equal(tidyStem('De que me servem as ondas do mar de\nCopacabana? Me deem chão liso.'), 'De que me servem as ondas do mar de Copacabana? Me deem chão liso.');
// Linhas numeradas não se juntam.
const numeradas = '01 As metáforas são símbolos e podem criar uma intensidade para\n02 prosperar e ampliar a perspectiva de cada um de nós nesta vida.';
assert.equal(tidyStem(numeradas), numeradas);

// No enunciado a quebra simples aparece; na conversa com a LuminIA, vira espaço.
{
  const { parseRichText, plainText } = await import('../src/lib/rich-text.ts');
  const text = '**Título**\nverso um\nverso _dois\n\nComando com $x\n+1$';
  assert.deepEqual(parseRichText('a\nb', { lineBreaks: true }), [{ kind: 'paragraph', children: [{ kind: 'text', text: 'a' }, { kind: 'break' }, { kind: 'text', text: 'b' }] }]);
  assert.deepEqual(parseRichText('a\nb'), [{ kind: 'paragraph', children: [{ kind: 'text', text: 'a b' }] }]);
  // Negrito que passa de uma linha continua negrito.
  assert.deepEqual(parseRichText('**a\nb**', { lineBreaks: true }), [{ kind: 'paragraph', children: [{ kind: 'bold', children: [{ kind: 'text', text: 'a' }, { kind: 'break' }, { kind: 'text', text: 'b' }] }] }]);
  assert.equal(plainText(parseRichText(text, { lineBreaks: true })), 'Título\nverso um\nverso _dois\n\nComando com x +1');
}

console.log('formatação das questões: ok');

// Trilhas do cadastro: o que cada uma tem vem das provas com questões publicadas.
{
  const { STUDY_TRACKS, studyTrackLabel, studyTrackOption, studyTrackSupport, trackBankExams } = await import('../src/lib/study-tracks.ts');
  const coverage = [{ exam: 'ENEM', questions: 93, years: [2024] }, { exam: 'FUVEST', questions: 78, years: [2027] }];
  assert.deepEqual(STUDY_TRACKS.map((t) => t.value), ['ENEM', 'FUVEST', 'UNICAMP', 'UNESP', 'UERJ', 'UECE', 'ITA', 'IME', 'OUTRO']);
  assert.equal(studyTrackLabel('OUTRO', ' ESA '), 'ESA');
  assert.equal(studyTrackLabel('OUTRO', ''), 'Outro vestibular ou concurso');
  assert.equal(studyTrackLabel('ESA'), null);
  const enem = studyTrackOption('ENEM')!;
  const unicamp = studyTrackOption('UNICAMP')!;
  assert.match(studyTrackSupport(enem, coverage), /^93 questões do ENEM no banco\./);
  assert.match(studyTrackSupport(unicamp, coverage), /Questões da Unicamp no banco em breve\.$/);
  // Sem os dados (API fora do ar), não promete questões nem "em breve".
  assert.doesNotMatch(studyTrackSupport(unicamp, null), /questões|em breve/i);
  // Publicou a primeira questão da Unicamp: a trilha muda sozinha.
  const withUnicamp = [...coverage, { exam: 'Unicamp', questions: 1, years: [2025] }];
  assert.match(studyTrackSupport(unicamp, withUnicamp), /^1 questão da Unicamp no banco\./);
  assert.deepEqual(trackBankExams(['UNICAMP', 'ENEM', 'UERJ', 'OUTRO'], withUnicamp), ['Unicamp', 'ENEM']);
  assert.deepEqual(trackBankExams(['ENEM'], null), []);
  const novas = [{ exam: 'UECE', questions: 691, years: [2026] }, { exam: 'ITA', questions: 411, years: [2026] }, { exam: 'IME', questions: 234, years: [2025] }];
  assert.match(studyTrackSupport(studyTrackOption('UECE')!, novas), /^691 questões da UECE no banco\./);
  assert.match(studyTrackSupport(studyTrackOption('ITA')!, novas), /^411 questões do ITA no banco\./);
  assert.match(studyTrackSupport(studyTrackOption('IME')!, novas), /^234 questões do IME no banco\./);
  assert.deepEqual(trackBankExams(['UECE', 'ITA', 'IME'], novas), ['UECE', 'ITA', 'IME']);
  console.log('trilhas do cadastro: ok');
}

// _itálico_ com sublinhado (legendas da Fuvest), sem pegar subscrito nem nome_de_variável.
{
  const { parseInline } = await import('../src/lib/rich-text.ts');
  const caption = parseInline('_Foto do site G1._');
  assert.equal(caption.length, 1);
  assert.equal(caption[0].kind, 'italic');
  assert.ok(parseInline('nome_de_arquivo e x_1').every((n) => n.kind === 'text'));
  assert.equal(parseInline('$x_1 + y_2$')[0].kind, 'math');
  console.log('itálico com sublinhado: ok');
}

// Edição com o ano: "FUVEST" + 2027 vira "FUVEST 2027", sem repetir o ano.
{
  const { editionLabel } = await import('../src/lib/edition-label.ts');
  assert.equal(editionLabel({ name: 'FUVEST', year: 2027 }), 'FUVEST 2027');
  assert.equal(editionLabel({ name: 'FUVEST 2027', year: 2027 }), 'FUVEST 2027');
  assert.equal(editionLabel({ name: 'ENEM', year: null }), 'ENEM');
  console.log('nome da edição: ok');
}
