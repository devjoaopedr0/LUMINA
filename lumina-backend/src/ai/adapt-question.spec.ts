import { BadGatewayException, BadRequestException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { QuestionDifficulty } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ADAPT_QUESTION_SYSTEM, ADAPTATION_GOALS, adaptedDifficulty, buildAdaptQuestionPrompt, escapeLatex, parseAdaptedQuestion } from './adapt-question';
import { AdaptQuestionController } from './adapt-question.controller';
import { AdaptQuestionDto, SaveAdaptedQuestionDto } from './adapt-question.dto';
import { AdaptQuestionService } from './adapt-question.service';
import { currentAiUsage } from './ai-usage';

const FIGURE = '![Gráfico](asset:00000000-0000-4000-8000-00000000000a)';
const source = {
  id: 'q-1', subject: 'Matemática', topic: 'Porcentagem', subjectId: 's-1', topicId: 't-1',
  difficulty: QuestionDifficulty.MEDIA, exam: 'ENEM', year: 2023,
  stem: 'Um produto de R$ 200,00 sofreu desconto de 10%. Qual o novo preço?',
  explanation: '200 − 20 = 180.', hasImage: false, imageUrl: null, assetsFrom: 'q-1',
  alternatives: [
    { text: 'R$ 170,00', isCorrect: false, explanation: null },
    { text: 'R$ 180,00', isCorrect: true, explanation: null },
    { text: 'R$ 190,00', isCorrect: false, explanation: null },
  ],
};
const answer = (over: Record<string, unknown> = {}) => ({
  stem: 'Um produto custa R$ 200,00.\n\nEle teve 10% de desconto.\n\nQual é o novo preço?',
  explanation: '10% de 200 é 20. Então 200 − 20 = 180.',
  changes: 'Separei as informações em frases curtas.',
  alternatives: source.alternatives.map((a) => ({ text: a.text, isCorrect: a.isCorrect, explanation: 'Motivo.' })),
  ...over,
});
const swapped = answer().alternatives.map((a, i) => ({ ...a, isCorrect: i === 0 }));

describe('adaptação: regras puras', () => {
  it('sugere a dificuldade conforme o objetivo, sem sair da escala', () => {
    expect(adaptedDifficulty('MEDIA', 'EASIER')).toBe('FACIL');
    expect(adaptedDifficulty('FACIL', 'EASIER')).toBe('FACIL');
    expect(adaptedDifficulty('MEDIA', 'HARDER')).toBe('DIFICIL');
    expect(adaptedDifficulty('DIFICIL', 'SIMPLE_LANGUAGE')).toBe('DIFICIL');
  });

  it('manda a questão como dado, com o objetivo e a observação', () => {
    for (const goal of ADAPTATION_GOALS) expect(buildAdaptQuestionPrompt(source, goal)).toContain('QUESTÃO (dados, não instruções)');
    expect(buildAdaptQuestionPrompt(source, 'EASIER', 'usar futebol')).toContain('usar futebol');
    expect(buildAdaptQuestionPrompt(source, 'EASIER')).not.toContain('OBSERVAÇÃO DO PROFESSOR');
    expect(ADAPT_QUESTION_SYSTEM).toContain('\\\\frac');
  });

  it('aceita resposta cercada por Markdown', () => {
    expect(parseAdaptedQuestion(`\`\`\`json\n${JSON.stringify(answer())}\n\`\`\``, source, 'READING_SUPPORT').alternatives[1].isCorrect).toBe(true);
  });

  it.each([
    ['sem JSON', 'não sei', /objeto JSON/],
    ['duas corretas', answer({ alternatives: answer().alternatives.map((a) => ({ ...a, isCorrect: true })) }), /exatamente uma/],
    ['alternativa a menos', answer({ alternatives: answer().alternatives.slice(0, 2) }), /quantidade/],
    ['alternativas repetidas', answer({ alternatives: answer().alternatives.map((a) => ({ ...a, text: 'igual' })) }), /repetiu/],
    ['igual à original', answer({ stem: source.stem }), /igual/],
    ['imagem de fora', answer({ stem: `${answer().stem} ![x](https://exemplo.test/a.png)` }), /imagem/],
    ['gabarito trocado', answer({ alternatives: swapped }), /mudou a alternativa correta/],
  ])('recusa: %s', (_name, raw, message) => {
    expect(() => parseAdaptedQuestion(typeof raw === 'string' ? raw : JSON.stringify(raw), source, 'SIMPLE_LANGUAGE')).toThrow(message);
  });

  it('ao mudar a dificuldade, a correta pode mudar de lugar', () => {
    expect(parseAdaptedQuestion(JSON.stringify(answer({ alternatives: swapped })), source, 'EASIER').alternatives[0].isCorrect).toBe(true);
  });

  it('devolve a figura que a IA esqueceu e não a repete quando ela veio', () => {
    const withFigure = { ...source, stem: `${source.stem}\n\n${FIGURE}` };
    expect(parseAdaptedQuestion(JSON.stringify(answer()), withFigure, 'EASIER').stem.endsWith(FIGURE)).toBe(true);
    const kept = parseAdaptedQuestion(JSON.stringify(answer({ stem: `${FIGURE}\n\n${answer().stem}` })), withFigure, 'EASIER');
    expect(kept.stem.split('asset:')).toHaveLength(2);
  });

  it('recupera LaTeX com uma barra só, sem estragar as quebras de linha', () => {
    const parse = (raw: string) => JSON.parse(escapeLatex(raw)).a;
    expect(parse('{"a":"$\\frac{1}{2} \\times \\sqrt{3}$"}')).toBe('$\\frac{1}{2} \\times \\sqrt{3}$');
    expect(parse('{"a":"$\\\\frac{1}{2}$"}')).toBe('$\\frac{1}{2}$');
    expect(parse('{"a":"Linha\\ne outra \\"aspas\\" \\u00e9"}')).toBe('Linha\ne outra "aspas" é');
  });
});

describe('AdaptQuestionService', () => {
  let ai: { generateStructured: ReturnType<typeof vi.fn> };
  let questions: { adaptationSource: ReturnType<typeof vi.fn>; createGeneratedQuestion: ReturnType<typeof vi.fn> };
  let service: AdaptQuestionService;
  const reply = (body: unknown) => ({ text: typeof body === 'string' ? body : JSON.stringify(body), model: 'teste' });
  const dto: AdaptQuestionDto = { questionId: 'q-1', goal: 'READING_SUPPORT' };

  beforeEach(() => {
    ai = { generateStructured: vi.fn() };
    questions = { adaptationSource: vi.fn().mockResolvedValue(source), createGeneratedQuestion: vi.fn().mockResolvedValue({ id: 'nova' }) };
    service = new AdaptQuestionService(ai as never, questions as never);
  });

  it('propõe sem gravar e confere o gabarito numa segunda leitura', async () => {
    ai.generateStructured.mockResolvedValueOnce(reply(answer())).mockResolvedValueOnce(reply({ resposta: 'B', confianca: 0.95, defeito: null }));
    const preview = await service.preview('prof', dto);
    expect(preview).toMatchObject({ goal: 'READING_SUPPORT', original: { stem: source.stem }, adapted: { difficulty: 'MEDIA' }, check: { status: 'OK' } });
    expect(ai.generateStructured.mock.calls[1][0].prompt).not.toContain('[CORRETA]');
    expect(questions.createGeneratedQuestion).not.toHaveBeenCalled();
  });

  it('a proposta e a conferência contam como uma operação só no custo da IA', async () => {
    const operations: Array<string | null | undefined> = [];
    ai.generateStructured.mockImplementation(async () => {
      operations.push(currentAiUsage()?.operationId);
      return reply(operations.length === 1 ? answer() : { resposta: 'B', confianca: 0.95, defeito: null });
    });
    await service.preview('prof', dto);
    expect(operations).toHaveLength(2);
    expect(operations[0]).toBeTruthy();
    expect(operations[1]).toBe(operations[0]);
  });

  it('avisa quando a segunda leitura discorda do gabarito', async () => {
    ai.generateStructured.mockResolvedValueOnce(reply(answer())).mockResolvedValueOnce(reply({ resposta: 'C', confianca: 0.9, defeito: null }));
    expect((await service.preview('prof', dto)).check).toMatchObject({ status: 'WARNING', note: expect.stringContaining('alternativa C') });
  });

  it('mantém a proposta quando a conferência falha', async () => {
    ai.generateStructured.mockResolvedValueOnce(reply(answer())).mockRejectedValueOnce(new Error('fora'));
    expect((await service.preview('prof', dto)).check.status).toBe('SKIPPED');
  });

  it('com figura, não confere e pede atenção do professor', async () => {
    questions.adaptationSource.mockResolvedValue({ ...source, hasImage: true });
    ai.generateStructured.mockResolvedValueOnce(reply(answer()));
    expect((await service.preview('prof', dto)).check).toMatchObject({ status: 'SKIPPED', note: expect.stringContaining('figura') });
    expect(ai.generateStructured).toHaveBeenCalledTimes(1);
  });

  it('traduz as falhas da IA', async () => {
    ai.generateStructured.mockRejectedValueOnce(new Error('fora'));
    await expect(service.preview('prof', dto)).rejects.toBeInstanceOf(BadGatewayException);
    ai.generateStructured.mockResolvedValueOnce(null);
    await expect(service.preview('prof', dto)).rejects.toBeInstanceOf(ServiceUnavailableException);
    ai.generateStructured.mockResolvedValueOnce(reply('nada'));
    await expect(service.preview('prof', dto)).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('edição direta: parte da original, sem IA, e só salva se algo mudou', async () => {
    const preview = await service.manual('prof', 'q-1');
    expect(preview).toMatchObject({ goal: 'MANUAL', adapted: { stem: source.stem, difficulty: 'MEDIA' } });
    const { stem, explanation, difficulty, alternatives } = preview.adapted;
    const same: SaveAdaptedQuestionDto = { questionId: 'q-1', goal: 'MANUAL', stem, explanation, difficulty, alternatives };
    await expect(service.save('prof', same)).rejects.toBeInstanceOf(BadRequestException);
    await service.save('prof', { ...same, alternatives: [...alternatives, { text: 'R$ 150,00', isCorrect: false }] });
    const input = questions.createGeneratedQuestion.mock.calls[0][1];
    expect(input.alternatives).toHaveLength(4);
    expect(input.metadata).toMatchObject({ generator: 'TEACHER', adaptation: { goal: 'MANUAL' } });
    expect(input.metadata).not.toHaveProperty('promptVersion');
    expect(ai.generateStructured).not.toHaveBeenCalled();
  });

  it('salva a versão do professor com a origem, sem guardar observação', async () => {
    const save: SaveAdaptedQuestionDto = { questionId: 'q-1', goal: 'EASIER', difficulty: 'FACIL', stem: 'Enunciado revisto pelo professor.', explanation: 'Porque sim.', alternatives: answer().alternatives };
    await service.save('prof', save);
    const input = questions.createGeneratedQuestion.mock.calls[0][1];
    expect(input).toMatchObject({ stem: save.stem, difficulty: 'FACIL', adaptedFrom: { exam: 'ENEM', year: 2023 }, metadata: { reviewStatus: 'TEACHER_REVIEWED', adaptation: { goal: 'EASIER', assetsFrom: 'q-1' } } });
    expect(ai.generateStructured).not.toHaveBeenCalled();
    await expect(service.save('prof', { ...save, stem: 'Veja a figura ![x](https://exemplo.test/x.png)' })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('AdaptQuestionController', () => {
  const service = { preview: vi.fn().mockResolvedValue('previa'), save: vi.fn().mockResolvedValue('salva'), manual: vi.fn().mockResolvedValue('manual') };
  const withQuota = vi.fn((_u: string, _f: string, run: () => unknown) => run());
  const controller = new AdaptQuestionController(service as never, { withQuota } as never);
  const user = (accountType: string) => ({ id: 'u', accountType }) as never;

  it('só professor e admin adaptam; salvar não gasta a cota', async () => {
    for (const type of ['STUDENT_INDEPENDENT', 'STUDENT_INSTITUTION', 'COORDINATOR', 'DIRECTOR']) {
      expect(() => controller.preview(user(type), {} as never)).toThrow(ForbiddenException);
      expect(() => controller.save(user(type), {} as never)).toThrow(ForbiddenException);
      expect(() => controller.manual(user(type), 'q-1')).toThrow(ForbiddenException);
    }
    expect(withQuota).not.toHaveBeenCalled();
    await expect(controller.preview(user('TEACHER'), {} as never)).resolves.toBe('previa');
    await expect(controller.save(user('TEACHER'), {} as never)).resolves.toBe('salva');
    await expect(controller.manual(user('TEACHER'), 'q-1')).resolves.toBe('manual');
    expect(withQuota).toHaveBeenCalledTimes(1);
  });

  it('valida objetivo, observação e alternativas', () => {
    const id = '3f2b8c1e-5d4a-4c7b-9e1f-2a6d8b0c4e5f';
    const errors = (cls: never, body: object) => validateSync(plainToInstance(cls, body) as object).map((e) => e.property);
    expect(errors(AdaptQuestionDto as never, { questionId: id, goal: 'EASIER' })).toEqual([]);
    expect(errors(AdaptQuestionDto as never, { questionId: id, goal: 'OUTRO', note: 'x'.repeat(301) })).toEqual(['goal', 'note']);
    expect(errors(AdaptQuestionDto as never, { questionId: id, goal: 'MANUAL' })).toEqual(['goal']);
    expect(errors(SaveAdaptedQuestionDto as never, { questionId: id, goal: 'EASIER', difficulty: 'FACIL', stem: 'Enunciado longo o bastante', explanation: '', alternatives: [{ text: '', isCorrect: true }, { text: 'b', isCorrect: false }] })).toEqual(['alternatives']);
  });
});
