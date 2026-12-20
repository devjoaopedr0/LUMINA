import { QuestionType } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { CaptureSchemaError } from '../capture/question-capture-schema';
import { insertAsset, placeFigure } from './exam-import.service';
import { commonPageWords, examPagePrompt, orphanFigureMarkers, pageCoverage, parseAnswerKeyReading, parseExamPage, pendingWarnings, questionTexts, toBankDraft } from './exam-page-schema';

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

describe('alternativas em imagem', () => {
  const graphs = ['A', 'B', 'C', 'D', 'E'].map((letra, i) => ({
    tipo: 'GRAFICO',
    pagina: 'ATUAL',
    caixa: { x: 0.1, y: 0.2 + i * 0.1, largura: 0.3, altura: 0.08 },
    descricao: `Gráfico da alternativa ${letra}`,
    necessario: true,
    alternativa: letra,
  }));

  it('mantém a alternativa com o marcador e liga cada figura à letra', () => {
    const raw = JSON.stringify({
      questoes: [question(131, {
        enunciado: 'Qual gráfico representa a corrente no LED?',
        alternativas: ['A', 'B', 'C', 'D', 'E'].map((letra, i) => ({ letra, texto: `[Figura ${i + 1}]`, completa: true })),
        elementos_visuais: graphs,
      })],
    });
    const [q] = parseExamPage(raw, slots).questions;
    expect(q.reading.type).toBe(QuestionType.MULTIPLE_CHOICE);
    expect(q.reading.alternatives.map((a) => a.text)).toEqual(['[Figura 1]', '[Figura 2]', '[Figura 3]', '[Figura 4]', '[Figura 5]']);
    expect(q.figures.map((f) => f.alternative)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(q.figures.every((f) => f.required)).toBe(true);
    const draft = toBankDraft(q, { examId: 'e', paperId: 'p', sourceUrl: null });
    expect(draft.type).toBe(QuestionType.MULTIPLE_CHOICE);
    expect(draft.alternatives?.map((a) => a.text)[2]).toBe('[Figura 3]');
  });

  it('alternativa sem texto mas com imagem da letra ganha o marcador', () => {
    const raw = JSON.stringify({
      questoes: [question(161, {
        enunciado: 'Qual é a vista superior do tanque? [Figura 1]',
        alternativas: ['A', 'B', 'C', 'D', 'E'].map((letra) => ({ letra, texto: '', completa: true })),
        elementos_visuais: [{ tipo: 'ILUSTRACAO', pagina: 'ATUAL', caixa: { x: 0.1, y: 0.1, largura: 0.5, altura: 0.2 }, descricao: 'Tanque', necessario: true }, ...graphs],
      })],
    });
    const [q] = parseExamPage(raw, slots).questions;
    expect(q.reading.type).toBe(QuestionType.MULTIPLE_CHOICE);
    expect(q.reading.alternatives.map((a) => a.text)).toEqual(['[Figura 2]', '[Figura 3]', '[Figura 4]', '[Figura 5]', '[Figura 6]']);
    expect(q.figures[0].alternative).toBeNull();
    expect(q.figures[1].alternative).toBe('A');
  });

  it('figura de alternativa entra na alternativa, e o novo recorte troca o anterior', () => {
    const alternatives = [{ id: 'a', text: '[Figura 2]' }, { id: 'b', text: '[Figura 3]' }];
    const first = placeFigure('Enunciado [Figura 1]', alternatives, 3, '![B](asset:x1)');
    expect(first).toEqual({ stem: 'Enunciado [Figura 1]', alternative: { id: 'b', text: '![B](asset:x1)' }, replacedPrevious: false });
    const again = placeFigure('Enunciado [Figura 1]', [alternatives[0], { id: 'b', text: '![B](asset:x1)' }], 3, '![B](asset:x2)', 'x1');
    expect(again).toEqual({ stem: 'Enunciado [Figura 1]', alternative: { id: 'b', text: '![B](asset:x2)' }, replacedPrevious: true });
    const stem = placeFigure('Enunciado [Figura 1]', alternatives, 1, '![g](asset:s1)');
    expect(stem).toEqual({ stem: 'Enunciado\n\n![g](asset:s1)', alternative: null, replacedPrevious: false });
    expect(placeFigure('Enunciado\n\n![g](asset:s1)', alternatives, 1, '![g](asset:s2)', 's1').stem).toBe('Enunciado\n\n![g](asset:s2)');
  });

  it('figura que a leitura não marcou vai para o destino escolhido', () => {
    const alternatives = [{ id: 'a', text: '' }, { id: 'b', text: 'Gráfico B' }, { id: 'c', text: '[Figura 4]' }];
    expect(placeFigure('Enunciado.', alternatives, 7, '![A](asset:n1)', null, 'A')).toEqual({ stem: 'Enunciado.', alternative: { id: 'a', text: '![A](asset:n1)' }, replacedPrevious: false });
    expect(placeFigure('Enunciado.', alternatives, 7, '![B](asset:n2)', null, 'B').alternative).toEqual({ id: 'b', text: 'Gráfico B\n\n![B](asset:n2)' });
    expect(placeFigure('Enunciado.', alternatives, 4, '![C](asset:n3)', null, 'C').alternative).toEqual({ id: 'c', text: '![C](asset:n3)' });
    // Enunciado: mesmo com marcador numa alternativa, o destino STEM manda.
    expect(placeFigure('Enunciado.', alternatives, 4, '![g](asset:n4)', null, 'STEM')).toEqual({ stem: 'Enunciado.\n\n![g](asset:n4)', alternative: null, replacedPrevious: false });
    // Letra sem alternativa: segue a regra de sempre (marcador ou fim do enunciado).
    expect(placeFigure('Enunciado.', alternatives, 9, '![x](asset:n5)', null, 'E').stem).toBe('Enunciado.\n\n![x](asset:n5)');
  });
});

describe('conferência do texto da página', () => {
  const header = 'Concurso Vestibular FUVEST 2027 Prova V1';
  const table = 'Técnicas de produção e organização produtiva da mineração de prata. Extração inicial, técnicas tradicionais de fundição, trabalho indígena compulsório. Introdução da técnica da amálgama, intensificação da mita, forte intervenção estatal, pico produtivo. Consolidação de distritos mineradores, trabalho misto, estrutura empresarial em formação.';
  const stem = 'Considerando o gráfico e o quadro interpretativo, é correto afirmar:';
  const alternatives = 'A alteração da curva produtiva resultou da combinação entre fatores técnicos. Os Andes foram ultrapassados.';
  const page = `${header}
21
${table}
${stem}
${alternatives}`;

  it('avisa quando uma tabela inteira ficou de fora (FUVEST 2027, questão 21)', () => {
    const coverage = pageCoverage(page, [stem, alternatives], commonPageWords([page, `${header} outra`, `${header} mais`, `${header} fim`]));
    expect(coverage.flagged).toBe(true);
    expect(coverage.ratio).toBeGreaterThan(0.5);
    expect(coverage.sample).toContain('mineracao');
  });

  it('não avisa quando tudo entrou, nem por cabeçalho e rodapé', () => {
    const ignore = commonPageWords([page, `${header} outra`, `${header} mais`, `${header} fim`]);
    expect([...ignore]).toEqual(expect.arrayContaining(['concurso', 'vestibular', 'fuvest']));
    expect(pageCoverage(page, [table, stem, alternatives], ignore).flagged).toBe(false);
  });

  it('a questão que começou na página anterior cobre a continuação', () => {
    expect(pageCoverage(table, [], new Set()).flagged).toBe(true);
    expect(pageCoverage(table, [`Texto da questão anterior. ${table}`], new Set()).flagged).toBe(false);
  });

  it('poucas palavras de fora (rótulos de gráfico, crédito) não viram aviso', () => {
    expect(pageCoverage(`${stem} ${alternatives} Fonte: Instituto Brasileiro`, [stem, alternatives], new Set()).flagged).toBe(false);
  });

  it('o texto da questão inclui textos de apoio e alternativas', () => {
    const [q] = parseExamPage(JSON.stringify({ questoes: [question(12)] }), slots).questions;
    expect(questionTexts(q).join(' ')).toContain('Um carro percorre');
    expect(questionTexts(q).join(' ')).toContain('20');
  });
});

describe('disciplina com nome único', () => {
  const draftWith = (disciplina: string) => {
    const [q] = parseExamPage(JSON.stringify({ questoes: [question(12, { classificacao: { area: 'Linguagens', disciplina, assunto: 'X', dificuldade: 'MEDIA' } })] }), slots).questions;
    return toBankDraft(q, { examId: 'e', paperId: 'p', sourceUrl: null }).subject;
  };
  it('junta as variações que a leitura usa', () => {
    expect(draftWith('Português')).toBe('Língua Portuguesa');
    expect(draftWith('Língua Inglesa')).toBe('Inglês');
    expect(draftWith('Inglês')).toBe('Inglês');
    expect(draftWith('quimica')).toBe('Química');
  });
  it('disciplina fora da lista fica como veio', () => {
    expect(draftWith('Interpretação de Texto')).toBe('Interpretação de Texto');
  });
});

describe('avisos que ainda valem', () => {
  const figure = 'A questão depende de 2 imagem(ns). Recorte a figura da foto para ela aparecer na questão.';
  const other = 'O reconhecimento não ficou seguro: compare o texto com a foto antes de salvar.';
  it('o aviso da figura sai depois do recorte; os outros ficam', () => {
    expect(pendingWarnings([figure], true)).toEqual([]);
    expect(pendingWarnings([figure], false)).toEqual([figure]);
    expect(pendingWarnings([figure, other], true)).toEqual([other]);
  });
});

describe('marcador de figura sem figura registrada', () => {
  it('acha o marcador que a leitura não registrou (texto de apoio repetido)', () => {
    expect(orphanFigureMarkers(['A figura a seguir.\n\n[Figura 1]\n\nTexto.'], [])).toEqual([1]);
    expect(orphanFigureMarkers(['[Figura 1] e [Figura 2]', 'alternativa [Figura 3]'], [1])).toEqual([2, 3]);
    expect(orphanFigureMarkers(['![Figura](asset:abc)'], [])).toEqual([]);
  });
});
