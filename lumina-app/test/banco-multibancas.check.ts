import assert from 'node:assert/strict';
import {
  answerDataFrom,
  answerEditorFrom,
  buildResponse,
  describeExpected,
  describeRubric,
  editorSum,
  emptyAnswerEditor,
  scoreSummary,
  STATUS_NEXT,
  sumParts,
} from '../src/lib/question-formats.ts';
import {
  bankPayloadFrom,
  describeChanges,
  emptyAlternatives,
  nextPartLabel,
  paperLabel,
  parseAnswerKeyText,
  parseImportJson,
  type BankQuestionForm,
} from '../src/lib/exam-bank.ts';
import { parseRichText, plainText } from '../src/lib/rich-text.ts';

// --- Resposta do aluno por formato
const vf = { statements: [{ label: 'I', text: 'a' }, { label: 'II', text: 'b' }] };
assert.deepEqual(buildResponse('TRUE_FALSE', vf, { answers: [true, null] }), { ok: false, message: 'Marque V ou F em todas as afirmações.' });
assert.deepEqual(buildResponse('TRUE_FALSE', vf, { answers: [true, false] }), { ok: true, response: { answers: [true, false] } });
assert.deepEqual(buildResponse('SUMMATION', null, { selected: [1, 4, 8] }), { ok: true, response: { sum: 13 } });
assert.deepEqual(buildResponse('SUMMATION', null, { selected: [] }), { ok: true, response: { sum: 0 } });
assert.deepEqual(buildResponse('NUMERIC', null, { value: '1.234,5' }), { ok: true, response: { value: 1234.5 } });
assert.deepEqual(buildResponse('NUMERIC', null, { value: '2.5' }), { ok: true, response: { value: 2.5 } });
assert.equal(buildResponse('NUMERIC', null, { value: 'abc' }).ok, false);
assert.equal(buildResponse('SHORT_TEXT', null, { text: '   ' }).ok, false);
assert.deepEqual(buildResponse('DISCURSIVE', null, { text: ' Minha resposta ' }), { ok: true, response: { text: 'Minha resposta' } });
assert.equal(buildResponse('ESSAY', null, {}).ok, false);

// --- Gabarito que volta depois de responder
assert.deepEqual(sumParts(13), [1, 4, 8]);
assert.equal(describeExpected('SUMMATION', 13), 'Soma 13 (01 + 04 + 08)');
assert.equal(describeExpected('TRUE_FALSE', [true, false], vf), 'I: V · II: F');
assert.equal(describeExpected('NUMERIC', { value: 9.8, unit: 'm/s²' }), '9,8 m/s²');
assert.equal(describeExpected('DISCURSIVE', { expected: 'Fotossíntese', rubric: null }), 'Fotossíntese');
assert.equal(describeRubric({ expected: 'Fotossíntese', rubric: 'Citar a luz.' }), 'Citar a luz.');
assert.equal(describeRubric({ expected: 'Fotossíntese', rubric: null }), '');
assert.equal(scoreSummary('TRUE_FALSE', 0.5, vf), 'Acertou 1 de 2 afirmações.');
assert.equal(scoreSummary('DISCURSIVE', null), 'Compare com a resposta esperada e avalie a sua.');
assert.equal(scoreSummary('DISCURSIVE', 0.5), 'Você marcou: acertei em parte.');

// --- Editor: answerData ida e volta
const editor = emptyAnswerEditor();
editor.propositions = [{ text: 'a', correct: true }, { text: 'b', correct: false }, { text: 'c', correct: true }];
assert.equal(editorSum(editor), 5);
assert.deepEqual(answerDataFrom('SUMMATION', editor), { propositions: [{ value: 1, text: 'a', correct: true }, { value: 2, text: 'b', correct: false }, { value: 4, text: 'c', correct: true }] });
editor.numericValue = '2,5';
editor.numericTolerance = '';
assert.deepEqual(answerDataFrom('NUMERIC', editor), { value: 2.5, tolerance: undefined, unit: undefined });
editor.accepted = 'Mitose\n\n meiose ';
assert.deepEqual(answerDataFrom('SHORT_TEXT', editor), { accepted: ['Mitose', 'meiose'] });
assert.equal(answerEditorFrom('NUMERIC', { value: 9.8, tolerance: 0.1, unit: 'm' }).numericValue, '9,8');
assert.deepEqual(answerEditorFrom('SHORT_TEXT', { accepted: ['a', 'b'] }).accepted, 'a\nb');

// --- Ciclo de publicação: não se publica direto do rascunho
assert.equal(STATUS_NEXT.DRAFT.includes('PUBLISHED'), false);
assert.equal(STATUS_NEXT.IN_REVIEW.includes('PUBLISHED'), true);

// --- Formulário → payload: só manda o que o formato usa
const form: BankQuestionForm = {
  type: 'COMPOSITE',
  subject: ' Química ',
  topic: '',
  difficulty: 'MEDIA',
  examId: 'e1',
  paperId: '',
  examNumber: '12',
  pageNumber: 'x',
  stem: 'Texto-base comum',
  explanation: '',
  sourceType: 'OFFICIAL',
  sourceName: '',
  sourceUrl: '',
  license: '',
  answerStatus: 'UNVERIFIED',
  alternatives: emptyAlternatives(),
  answer: emptyAnswerEditor(),
  parts: [
    { partLabel: 'A', type: 'DISCURSIVE', stem: 'Explique', explanation: '', alternatives: emptyAlternatives(), answer: { ...emptyAnswerEditor(), expected: 'Porque sim' } },
    { partLabel: 'b', type: 'MULTIPLE_CHOICE', stem: 'Escolha', explanation: '', alternatives: [{ text: 'x', isCorrect: true, explanation: '' }, { text: 'y', isCorrect: false, explanation: '' }, { text: '', isCorrect: false, explanation: '' }], answer: emptyAnswerEditor() },
  ],
};
const payload = bankPayloadFrom(form, answerDataFrom);
assert.equal(payload.subject, 'Química');
assert.equal(payload.examNumber, 12);
assert.equal('pageNumber' in payload, false);
assert.equal('alternatives' in payload, false);
assert.equal('topic' in payload, false);
assert.deepEqual(payload.parts?.[0], { partLabel: 'a', type: 'DISCURSIVE', stem: 'Explique', answerData: { expected: 'Porque sim', rubric: undefined } });
assert.deepEqual(payload.parts?.[1].alternatives, [{ text: 'x', isCorrect: true }, { text: 'y', isCorrect: false }]);
assert.equal(nextPartLabel([{ partLabel: 'a' }, { partLabel: 'b' }]), 'c');

// --- Gabarito oficial colado como texto
assert.deepEqual(parseAnswerKeyText('1 C\n2-a\n3: X\n04) e'), { answers: { '1': 'C', '2': 'A', '3': 'X', '4': 'E' }, invalid: [] });
assert.deepEqual(parseAnswerKeyText('CAEBD'), { answers: { '1': 'C', '2': 'A', '3': 'E', '4': 'B', '5': 'D' }, invalid: [] });
assert.deepEqual(parseAnswerKeyText('1 C\nquestão dois').invalid, ['questão dois']);

// --- Importação em lote
assert.equal(parseImportJson('não é json').ok, false);
assert.equal(parseImportJson('[]').ok, false);
assert.equal(parseImportJson('[{"type":"NUMERIC"}]').ok, false);
assert.equal(parseImportJson('{"questions":[{"type":"NUMERIC","stem":"Quanto?"}]}').ok, true);

// --- Rótulos
assert.equal(paperLabel({ edition: '', bookletName: 'Prova V', bookletColor: null, language: null }, '1ª fase'), '1ª fase · Prova V');
assert.equal(paperLabel({ edition: '', bookletName: null, bookletColor: null, language: null }), 'Caderno único');
assert.deepEqual(describeChanges({ year: { from: 2023, to: 2024 }, explanation: { from: null, to: 'x' } }), ['Ano: 2023 → 2024', 'Comentário: — → x']);

// --- Enunciado: tabela e imagem
const blocks = parseRichText('Observe a tabela:\n\n| Metal | Densidade |\n|---|---|\n| Ferro | 7,9 |\n| Ouro | 19,3 |\n\n![Gráfico de barras](asset:123e4567-e89b-12d3-a456-426614174000)\n\nQual é o mais denso?');
assert.deepEqual(blocks.map((b) => b.kind), ['paragraph', 'table', 'image', 'paragraph']);
const table = blocks[1];
assert.ok(table.kind === 'table');
assert.equal(table.header?.length, 2);
assert.equal(table.rows.length, 2);
const image = blocks[2];
assert.ok(image.kind === 'image' && image.src === 'asset:123e4567-e89b-12d3-a456-426614174000' && image.alt === 'Gráfico de barras');
// Imagem só de endereço seguro: http e javascript: ficam como texto.
assert.equal(parseRichText('![x](http://site/a.png)')[0].kind, 'paragraph');
assert.equal(parseRichText('![x](javascript:alert(1))')[0].kind, 'paragraph');
// Tabela sem cabeçalho e barra escapada.
const raw = parseRichText('| a \\| b | c |');
assert.ok(raw[0].kind === 'table' && raw[0].header === null);
assert.match(plainText(raw), /a \| b \| c/);
assert.match(plainText(blocks), /\[imagem: Gráfico de barras\]/);

console.log('banco-multibancas: ok');
