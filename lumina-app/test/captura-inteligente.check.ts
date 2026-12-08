import assert from 'node:assert/strict';
import {
  capturePayload,
  checkPickedFile,
  checkResolution,
  cleanSource,
  formFromReading,
  formProblems,
  move,
  publicationBlock,
  replaceFigurePlaceholders,
  sourceOptionOf,
  type CaptureReading,
  insertFigure,
} from '../src/lib/capture.ts';
import { parseRichText } from '../src/lib/rich-text.ts';

const reading = (patch: Partial<CaptureReading> = {}): CaptureReading => ({
  originalNumber: '12',
  type: 'MULTIPLE_CHOICE',
  supportTexts: [{ text: 'Texto de apoio.', source: 'Fonte X' }],
  stem: 'Qual é a velocidade média do carro?',
  instructions: null,
  alternatives: [
    { label: 'A', text: '10 m/s', complete: true },
    { label: 'B', text: '20 m/s', complete: true },
    { label: 'C', text: '30 m/s', complete: true },
  ],
  propositions: [],
  parts: [],
  visuals: [],
  illegible: [],
  classification: { area: 'Ciências da Natureza', subject: 'Física', topic: 'Cinemática', subtopic: 'Velocidade média', difficulty: 'MEDIA' },
  inferred: ['disciplina'],
  confidence: 0.9,
  warnings: [],
  needsReview: false,
  ...patch,
});

// --- Arquivos e fotos ---
assert.equal(checkPickedFile({ type: 'image/jpeg', size: 1000, name: 'q.jpg' }, 0), null);
assert.equal(checkPickedFile({ type: 'image/webp', size: 1000, name: 'q.webp' }, 0), null);
assert.equal(checkPickedFile({ type: '', size: 1000, name: 'q.PNG' }, 0), null, 'sem tipo, vale a extensão');
assert.match(checkPickedFile({ type: 'application/pdf', size: 1000, name: 'q.pdf' }, 0) ?? '', /Formato não aceito/);
assert.match(checkPickedFile({ type: 'image/gif', size: 1000, name: 'q.gif' }, 0) ?? '', /Formato não aceito/);
assert.match(checkPickedFile({ type: 'image/png', size: 0, name: 'q.png' }, 0) ?? '', /vazio/);
assert.match(checkPickedFile({ type: 'image/png', size: 30 * 1024 * 1024, name: 'q.png' }, 0) ?? '', /25 MB/);
assert.match(checkPickedFile({ type: 'image/png', size: 10, name: 'q.png' }, 6) ?? '', /máximo/);
assert.equal(checkResolution(1200, 900), null);
assert.match(checkResolution(300, 900) ?? '', /resolução baixa/);
assert.match(checkResolution(0, 0) ?? '', /corrompido/);

// Páginas mantêm a ordem escolhida.
assert.deepEqual(move(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
assert.deepEqual(move(['a', 'b', 'c'], 0, 5), ['a', 'b', 'c']);

// --- Formulário a partir da leitura: nunca marca resposta ---
const form = formFromReading(reading());
assert.equal(form.knowsAnswer, false);
assert.equal(form.alternatives.length, 3);
assert.ok(form.alternatives.every((a) => !a.isCorrect), 'a LuminIA não presume gabarito');
assert.equal(form.subject, 'Física');
assert.equal(form.topic, 'Cinemática · Velocidade média');
assert.match(form.stem, /Texto de apoio\.[\s\S]*Fonte X[\s\S]*velocidade média/);

// Sem gabarito: múltipla escolha vai sem alternativa correta.
const noKey = capturePayload(form);
assert.equal(noKey.alternatives?.filter((a) => a.isCorrect).length, 0);
assert.deepEqual(formProblems(form).blocking, []);
assert.ok(formProblems(form).notes.some((n) => /sem correção automática/.test(n)));

// Com gabarito: exige exatamente uma marcada.
const withKey = { ...form, knowsAnswer: true };
assert.ok(formProblems(withKey).blocking.some((b) => /alternativa correta/.test(b)));
const marked = { ...withKey, alternatives: withKey.alternatives.map((a, i) => ({ ...a, isCorrect: i === 1 })) };
assert.deepEqual(formProblems(marked).blocking, []);
assert.equal(capturePayload(marked).alternatives?.findIndex((a) => a.isCorrect), 1);
// Marcada mas "não sei a resposta": a marcação não vai.
assert.equal(capturePayload({ ...marked, knowsAnswer: false }).alternatives?.filter((a) => a.isCorrect).length, 0);

// Faltando enunciado ou disciplina: bloqueia.
assert.ok(formProblems({ ...form, stem: '' }).blocking.some((b) => /enunciado/.test(b)));
assert.ok(formProblems({ ...form, subject: ' ' }).blocking.some((b) => /disciplina/.test(b)));
assert.ok(formProblems({ ...form, stem: 'A [ilegível] B' }).notes.some((n) => /ilegível/.test(n)));

// Verdadeiro ou falso sem gabarito: as afirmações passam para o enunciado.
const tf = formFromReading(reading({ type: 'TRUE_FALSE', alternatives: [], propositions: [{ label: 'I', text: 'Primeira.' }, { label: 'II', text: 'Segunda.' }] }));
assert.ok(tf.answer.statements.every((s) => !s.correct));
const tfPayload = capturePayload(tf);
assert.equal(tfPayload.answerData, undefined);
assert.match(tfPayload.stem, /I\. Primeira\.\n\nII\. Segunda\./);
const tfKey = capturePayload({ ...tf, knowsAnswer: true });
assert.ok(tfKey.answerData && Array.isArray((tfKey.answerData as { statements: unknown[] }).statements));
assert.doesNotMatch(tfKey.stem, /Primeira/);

// Somatório sem gabarito: proposições numeradas 01, 02, 04…
const sum = formFromReading(reading({ type: 'SUMMATION', alternatives: [], propositions: [{ label: '01', text: 'Um.' }, { label: '02', text: 'Dois.' }, { label: '04', text: 'Quatro.' }] }));
assert.match(capturePayload(sum).stem, /01\) Um\.\n\n02\) Dois\.\n\n04\) Quatro\./);

// Subitens: cada item vira parte, sem gabarito.
const composite = formFromReading(reading({ type: 'COMPOSITE', alternatives: [], parts: [{ label: 'a', stem: 'Calcule x.' }, { label: 'b', stem: 'Explique.' }] }));
const compositePayload = capturePayload(composite);
assert.equal(compositePayload.parts?.length, 2);
assert.equal(compositePayload.parts?.[0].partLabel, 'a');
assert.equal(compositePayload.parts?.[0].answerData, undefined);

// Leitura que falhou: formulário vazio para digitar.
const manual = formFromReading(null);
assert.equal(manual.stem, '');
assert.equal(manual.alternatives.length, 5);
assert.ok(manual.alternatives.every((a) => !a.isCorrect));

// --- Figuras recortadas ---
assert.equal(replaceFigurePlaceholders('A ![F](figura:1) B ![G](figura:2)', new Map([[1, 'abc']])), 'A ![F](asset:abc) B ![G](figura:2)');

// --- Origem e direitos ---
assert.equal(sourceOptionOf({ kind: 'VESTIBULAR', institution: 'fuvest' }), 'FUVEST');
assert.equal(sourceOptionOf({ kind: 'VESTIBULAR', institution: 'UFPE' }), 'VESTIBULAR');
assert.equal(sourceOptionOf(null), '');
assert.equal(publicationBlock({ kind: 'ENEM', year: 2023 }), null);
assert.match(publicationBlock({ kind: 'ENEM' }) ?? '', /ano/);
assert.match(publicationBlock({ kind: 'VESTIBULAR', year: 2020 }) ?? '', /instituição/);
assert.match(publicationBlock({ kind: 'BOOK' }) ?? '', /acervo/);
assert.match(publicationBlock({ kind: 'UNKNOWN' }) ?? '', /acervo/);
assert.match(publicationBlock({ kind: 'AUTHORED', authorshipDeclared: true }) ?? '', /autorize/);
assert.equal(publicationBlock({ kind: 'AUTHORED', authorshipDeclared: true, licenseAccepted: true }), null);
assert.match(publicationBlock(null) ?? '', /origem/);

// Declaração limpa: o servidor recusa link vazio.
assert.deepEqual(cleanSource({ kind: 'ENEM', institution: ' ENEM ', year: 2022, sourceUrl: '', details: null, phase: '  ' }), { kind: 'ENEM', institution: 'ENEM', year: 2022 });

// Figura recortada: entra no lugar do marcador "[Figura N]" e aparece na prévia.
const withMarker = insertFigure('O gráfico abaixo mostra a posição. [Figura 1] A velocidade média é', 1, 'Gráfico');
assert.equal(withMarker, 'O gráfico abaixo mostra a posição.\n\n![Gráfico](figura:1)\n\nA velocidade média é');
assert.equal(insertFigure('Enunciado sem marcador', 2, ''), 'Enunciado sem marcador\n\n![Figura 2](figura:2)\n');
assert.ok(parseRichText(withMarker).some((b) => b.kind === 'image' && b.src === 'figura:1'));

console.log('captura inteligente: ok');
