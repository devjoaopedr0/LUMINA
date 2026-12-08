import { QuestionType } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { CaptureSchemaError } from '../capture/question-capture-schema';
import { insertAsset } from './exam-import.service';
import { examPagePrompt, parseAnswerKeyReading, parseExamPage, toBankDraft } from './exam-page-schema';

const slots = [
  { slot: 'ANTERIOR' as const, pageNumber: 4 },
  { slot: 'ATUAL' as const, pageNumber: 5 },
  { slot: 'SEGUINTE' as const, pageNumber: 6 },
];

const question = (numero: unknown, extra: Record<string, unknown> = {}) => ({
  numero,
  tipo: 'MULTIPLA_ESCOLHA',
  textos_apoio: [{ texto: 'Texto para as questões 12 e 13. Um carro percorre…', fonte: 'Adaptado de Física Hoje' }],
  enunciado: 'QUESTÃO 12 - A velocidade média do carro, em m/s, é [Figura 1]',
  alternativas: ['4', '8', '10', '20', '40'].map((texto, i) => ({ letra: 'ABCDE'[i], texto, completa: true })),
  elementos_visuais: [{ tipo: 'GRAFICO', pagina: 'SEGUINTE', caixa: { x: 10, y: 20, largura: 50, altura: 30 }, descricao: 'Posição × tempo', necessario: true }],
  classificacao: { area: 'Ciências da Natureza', disciplina: 'Física', assunto: 'Cinemática', dificuldade: 'MEDIA' },
  confianca: 0.9,
  ...extra,
});

describe('leitura de página da prova', () => {
  it('confere as questões, ordena por número e converte a caixa da figura', () => {
    const raw = JSON.stringify({ questoes: [question('13'), question(12)], observacoes: null });
    const reading = parseExamPage(raw, slots);
    expect(reading.questions.map((q) => q.number)).toEqual([12, 13]);
    const q = reading.questions[0];
    expect(q.reading.type).toBe(QuestionType.MULTIPLE_CHOICE);
    expect(q.reading.stem).not.toMatch(/^QUESTÃO/);
    // "SEGUINTE" é a página 6 do PDF; a caixa veio em porcentagem.
    expect(q.figures[0]).toMatchObject({ index: 1, pageNumber: 6, box: { x: 0.1, y: 0.2, width: 0.5, height: 0.3 }, required: true });
  });

  it('separa o que não dá para gravar sem derrubar a página', () => {
    const raw = JSON.stringify({ questoes: [question(null), question(7), question(7), question(8, { enunciado: '' })] });
    const reading = parseExamPage(raw, slots);
    expect(reading.questions.map((q) => q.number)).toEqual([7]);
    expect(reading.skipped).toHaveLength(3);
  });

  it('página sem questão é uma leitura válida; resposta fora do formato não é', () => {
    expect(parseExamPage('{"questoes": [], "observacoes": "Capa da prova"}', slots)).toMatchObject({ questions: [], notes: 'Capa da prova' });
    expect(() => parseExamPage('não é json', slots)).toThrow(CaptureSchemaError);
    expect(() => parseExamPage('{"questoes": "x"}', slots)).toThrow(CaptureSchemaError);
  });

  it('o pedido diz qual imagem é qual página e avisa quando o PDF é escaneado', () => {
    const prompt = examPagePrompt([
      { slot: 'ATUAL', pageNumber: 1, text: 'QUESTÃO 1 …' },
      { slot: 'SEGUINTE', pageNumber: 2, text: null },
    ]);
    expect(prompt).toContain('Imagem 1: página ATUAL (página 1 do PDF)');
    expect(prompt).toContain('(sem texto: PDF escaneado)');
  });
});

describe('rascunho para o banco', () => {
  const context = { examId: 'e', paperId: 'p', sourceUrl: 'https://fuvest.br/prova.pdf' };

  it('múltipla escolha vai sem alternativa marcada, com o texto de apoio e a fonte', () => {
    const [q] = parseExamPage(JSON.stringify({ questoes: [question(12)] }), slots).questions;
    const draft = toBankDraft(q, context);
    expect(draft).toMatchObject({ type: QuestionType.MULTIPLE_CHOICE, examNumber: 12, paperId: 'p', subject: 'Física', topic: 'Cinemática', difficulty: 'MEDIA' });
    expect(draft.alternatives?.every((a) => !a.isCorrect)).toBe(true);
    expect(draft.stem).toContain('_Adaptado de Física Hoje_');
  });

  it('somatório sem gabarito vira discursiva com as proposições no enunciado', () => {
    const raw = JSON.stringify({
      questoes: [question(3, { tipo: 'SOMATORIO', alternativas: [], proposicoes: [{ rotulo: '1', texto: 'A Terra é redonda.' }, { rotulo: '02', texto: 'O Sol gira.' }] })],
    });
    const draft = toBankDraft(parseExamPage(raw, slots).questions[0], context);
    expect(draft.type).toBe(QuestionType.DISCURSIVE);
    expect(draft.stem).toContain('01) A Terra é redonda.');
    expect(draft.alternatives).toBeUndefined();
  });
});

describe('gabarito', () => {
  it('lido da imagem: fica só número → letra ou anulada', () => {
    const { answers, notes } = parseAnswerKeyReading('{"respostas": {"1": "a", "02": "C", "3": "Anulada", "x": "B", "4": "F"}, "observacoes": "Caderno azul"}');
    expect(answers).toEqual({ '1': 'A', '2': 'C', '3': 'ANULADA' });
    expect(notes).toBe('Caderno azul');
  });

  it('lê pares [número, posição] com A=1 e anulada=0', () => {
    const { answers } = parseAnswerKeyReading('{"respostas": [[91, 2], [92, "3"], [129, 0], [130, 9], ["x", 1], [131]], "observacoes": null}');
    expect(answers).toEqual({ '91': 'B', '92': 'C', '129': 'ANULADA' });
  });
});

describe('figura no enunciado', () => {
  it('entra no lugar do marcador, ou no fim', () => {
    expect(insertAsset('O gráfico [Figura 1] mostra a posição.', 1, '![g](asset:x)')).toBe('O gráfico\n\n![g](asset:x)\n\nmostra a posição.');
    expect(insertAsset('Sem marcador.', 2, '![g](asset:y)')).toBe('Sem marcador.\n\n![g](asset:y)');
  });
});

describe('leitura com LaTeX de barra só', () => {
  it('aceita \\% e \\cdot sem estragar \\n e \\"', () => {
    const raw = String.raw`{"questoes":[{"numero":151,"pagina":"ATUAL","tipo":"MULTIPLA_ESCOLHA","enunciado":"Cresceu $135,25\%$.\nQual é o \"valor\" de $2 \cdot 3$?","alternativas":[{"letra":"A","texto":"1"},{"letra":"B","texto":"2"}]}]}`;
    const reading = parseExamPage(raw, [{ slot: 'ATUAL', pageNumber: 20 }]);
    expect(reading.questions[0].reading.stem).toBe('Cresceu $135,25\\%$.\nQual é o "valor" de $2 \\cdot 3$?');
  });
});
