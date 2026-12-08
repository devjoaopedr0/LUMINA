import { QuestionType } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { normalizeForMatch, rankDuplicates, scoreDuplicate, searchTerms, textHash } from './capture-duplicates';
import { captureImageKey, CaptureImageError, checkCaptureImage, sniffImage } from './capture-images';
import { checkPublication, describeSource } from './capture-rights';
import { CaptureNotReadableError, CaptureSchemaError, parseCaptureReading, stemMarkdown } from './question-capture-schema';

/** PNG mínimo com IHDR (largura × altura) e enchimento até `bytes`. */
export function fakePng(width = 1200, height = 1600, bytes = 4096): Buffer {
  const head = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
  head.writeUInt32BE(13, 8);
  head.write('IHDR', 12, 'ascii');
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  return Buffer.concat([head, Buffer.alloc(Math.max(0, bytes - 24), 7)]);
}

/** JPEG mínimo: SOI, APP0 e SOF0 com as dimensões. */
export function fakeJpeg(width = 1000, height = 1400, bytes = 4096): Buffer {
  const soi = Buffer.from([0xff, 0xd8]);
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, ...Buffer.from('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  const sof = Buffer.alloc(19);
  sof.writeUInt16BE(0xffc0, 0);
  sof.writeUInt16BE(17, 2);
  sof[4] = 8;
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  const body = Buffer.concat([soi, app0, sof]);
  return Buffer.concat([body, Buffer.alloc(Math.max(0, bytes - body.length), 0)]);
}

const reading = (data: object) => JSON.stringify(data);

describe('Captura Inteligente — reconhecimento (formato validado)', () => {
  it('estrutura uma questão objetiva sem trazer gabarito', () => {
    const result = parseCaptureReading(
      '```json\n' +
        reading({
          legivel: true,
          numero_original: 'Questão 97',
          tipo: 'MULTIPLA_ESCOLHA',
          textos_apoio: [{ texto: 'Texto I: a água ferve a 100 °C ao nível do mar.', fonte: 'Adaptado de Física Básica.' }],
          enunciado: 'QUESTÃO 97 – A temperatura de ebulição da água depende da',
          alternativas: [
            { letra: 'A', texto: 'pressão atmosférica.' },
            { letra: 'B', texto: 'massa de água.' },
            { letra: 'C', texto: 'cor do recipiente.' },
            { letra: 'D', texto: 'forma do recipiente.' },
            { letra: 'E', texto: 'quantidade de sal.' },
          ],
          // O modelo não deveria mandar, mas, se mandar, é ignorado.
          resposta_correta: 'A',
          classificacao: { area: 'Ciências da Natureza', disciplina: 'Física', assunto: 'Termologia', dificuldade: 'FACIL' },
          confianca: 0.95,
        }) +
        '\n```',
      1,
    );
    expect(result.type).toBe(QuestionType.MULTIPLE_CHOICE);
    expect(result.stem).toBe('A temperatura de ebulição da água depende da');
    expect(result.originalNumber).toBe('97');
    expect(result.alternatives.map((a) => a.label)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(JSON.stringify(result)).not.toMatch(/correta|isCorrect/);
    expect(result.classification).toMatchObject({ area: 'Ciências da Natureza', subject: 'Física', difficulty: 'FACIL' });
    expect(result.inferred).toEqual(expect.arrayContaining(['disciplina', 'dificuldade']));
    expect(result.needsReview).toBe(false);
    expect(stemMarkdown(result)).toContain('_Adaptado de Física Básica._');
  });

  it('reconhece questão discursiva com subitens', () => {
    const result = parseCaptureReading(
      reading({
        tipo: 'SUBITENS',
        enunciado: 'Uma bola é lançada verticalmente para cima com velocidade de 20 m/s.',
        subitens: [
          { rotulo: 'a)', enunciado: 'Calcule a altura máxima.' },
          { rotulo: 'b)', enunciado: 'Calcule o tempo de subida.' },
        ],
        confianca: 0.9,
      }),
      1,
    );
    expect(result.type).toBe(QuestionType.COMPOSITE);
    expect(result.parts).toEqual([
      { label: 'a', stem: 'Calcule a altura máxima.' },
      { label: 'b', stem: 'Calcule o tempo de subida.' },
    ]);
  });

  it('preserva equações em LaTeX (frações, potências, raízes, matrizes, notação científica)', () => {
    const stem = 'Resolva $\\frac{x^{2}-1}{\\sqrt{3}} = 6{,}02 \\times 10^{23}$ e calcule $\\det\\begin{pmatrix}1 & 2 \\\\ 3 & 4\\end{pmatrix}$.';
    const result = parseCaptureReading(reading({ tipo: 'NUMERICA', enunciado: stem, confianca: 0.9 }), 1);
    expect(result.stem).toBe(stem);
    expect(result.type).toBe(QuestionType.NUMERIC);
  });

  it('lista imagens e tabelas e pede revisão quando a figura não virou texto', () => {
    const result = parseCaptureReading(
      reading({
        tipo: 'MULTIPLA_ESCOLHA',
        enunciado: 'Observe o gráfico [Figura 1] e a tabela.\n\n| x | y |\n| --- | --- |\n| 1 | 2 |',
        alternativas: [{ letra: 'A', texto: '1' }, { letra: 'B', texto: '2' }, { letra: 'C', texto: '3' }, { letra: 'D', texto: '4' }],
        elementos_visuais: [
          { tipo: 'GRÁFICO', pagina: 2, descricao: 'Velocidade × tempo', necessario: true, transcrito: false },
          { tipo: 'TABELA', pagina: 9, descricao: 'x e y', necessario: true, transcrito: true },
        ],
        confianca: 0.9,
      }),
      2,
    );
    expect(result.visuals).toEqual([
      expect.objectContaining({ kind: 'GRAFICO', page: 2, required: true, transcribed: false }),
      // Página fora do intervalo vira a última enviada.
      expect.objectContaining({ kind: 'TABELA', page: 2, transcribed: true }),
    ]);
    expect(result.stem).toContain('| --- | --- |');
    expect(result.needsReview).toBe(true);
    expect(result.warnings.join(' ')).toMatch(/Recorte a figura/);
  });

  it('marca trechos ilegíveis e alternativas cortadas, sem completar', () => {
    const result = parseCaptureReading(
      reading({
        tipo: 'MULTIPLA_ESCOLHA',
        enunciado: 'O autor defende que [ilegível] é essencial para a democracia.',
        alternativas: [{ letra: 'A', texto: 'a imprensa livre' }, { letra: 'B', texto: 'o voto obri', completa: false }],
        trechos_ilegiveis: ['defende que [ilegível] é'],
        confianca: 0.9,
      }),
      1,
    );
    expect(result.illegible).toEqual(['defende que [ilegível] é']);
    expect(result.alternatives[1]).toEqual({ label: 'B', text: 'o voto obri', complete: false });
    expect(result.confidence).toBeLessThan(0.9);
    expect(result.needsReview).toBe(true);
    expect(result.warnings.join(' ')).toMatch(/ilegível/);
  });

  it('avisa quando não há questão legível', () => {
    expect(() => parseCaptureReading(reading({ legivel: false, motivo: 'foto desfocada' }), 1)).toThrow(CaptureNotReadableError);
    expect(() => parseCaptureReading(reading({ legivel: false, motivo: 'foto desfocada' }), 1)).toThrow(/foto desfocada/);
  });

  it('recusa resposta fora do formato (não confia no JSON da IA)', () => {
    expect(() => parseCaptureReading('não consegui', 1)).toThrow(CaptureSchemaError);
    expect(() => parseCaptureReading(reading({ enunciado: 'Enunciado com tamanho suficiente.', alternativas: 'A) 1 B) 2' }), 1)).toThrow(CaptureSchemaError);
    expect(() => parseCaptureReading(reading({ enunciado: { texto: 'x' } }), 1)).toThrow(CaptureSchemaError);
    expect(() => parseCaptureReading(reading({ enunciado: 'Enunciado com tamanho suficiente.', alternativas: [{ letra: 'A', texto: 1, completa: 'sim' }] }), 1)).toThrow(CaptureSchemaError);
  });

  it('deduz o tipo quando o modelo não informa e registra como inferido', () => {
    const result = parseCaptureReading(reading({ tipo: 'QUALQUER', enunciado: 'Explique o ciclo da água com suas palavras.' }), 1);
    expect(result.type).toBe(QuestionType.DISCURSIVE);
    expect(result.inferred).toContain('tipo');
  });
});

describe('Captura Inteligente — validação das imagens', () => {
  const b64 = (buffer: Buffer) => buffer.toString('base64');

  it('aceita PNG, JPEG e WEBP pelo conteúdo e lê a resolução', () => {
    expect(checkCaptureImage(b64(fakePng(1200, 1600)))).toMatchObject({ mimeType: 'image/png', width: 1200, height: 1600 });
    expect(checkCaptureImage(`data:image/jpeg;base64,${b64(fakeJpeg(1000, 1400))}`, 'image/jpg')).toMatchObject({ mimeType: 'image/jpeg', width: 1000, height: 1400 });
    const webp = Buffer.alloc(4096);
    webp.write('RIFF', 0, 'ascii');
    webp.write('WEBP', 8, 'ascii');
    webp.write('VP8X', 12, 'ascii');
    webp.writeUIntLE(799, 24, 3);
    webp.writeUIntLE(1199, 27, 3);
    expect(checkCaptureImage(b64(webp))).toMatchObject({ mimeType: 'image/webp', width: 800, height: 1200 });
    expect(sniffImage(Buffer.from('GIF89a'))).toBeNull();
  });

  it('recusa formato, tipo declarado, tamanho, resolução e arquivo corrompido', () => {
    expect(() => checkCaptureImage(b64(Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(4000)])))).toThrow(/JPG, PNG ou WEBP/);
    expect(() => checkCaptureImage(b64(fakePng()), 'image/jpeg')).toThrow(/não confere/);
    expect(() => checkCaptureImage(b64(fakePng(1200, 1600, 3.5 * 1024 * 1024)))).toThrow(/3 MB/);
    expect(() => checkCaptureImage(b64(fakePng(300, 200)))).toThrow(/resolução baixa/);
    expect(() => checkCaptureImage('@@@ não é base64 @@@')).toThrow(CaptureImageError);
    expect(() => checkCaptureImage(b64(Buffer.from([0xff, 0xd8, 0xff, ...Buffer.alloc(4000, 1)])))).toThrow(/corrompido/);
    // Figura recortada pode ser pequena.
    expect(checkCaptureImage(b64(fakePng(120, 80, 1024)), undefined, { minSide: 24 }).width).toBe(120);
  });

  it('guarda cada arquivo em pasta do próprio aluno', () => {
    expect(captureImageKey('u1', 'c1', 'i1', 'image/webp')).toBe('captures/u1/c1/i1.webp');
  });
});

describe('Captura Inteligente — duplicidade', () => {
  const stem = 'Um carro percorre 120 km em 2 horas com velocidade constante. Qual é a velocidade média do carro durante o percurso?';
  const alternatives = ['30 km/h', '60 km/h', '90 km/h', '120 km/h', '240 km/h'];

  it('mesmo texto (com acento, maiúsculas e pontuação diferentes) é duplicata provável', () => {
    const match = scoreDuplicate({ stem, alternatives }, { id: 'q1', stem: stem.toUpperCase().replace(/[.?]/g, ''), alternatives, textHash: textHash(stem, alternatives) });
    expect(match).toMatchObject({ level: 'PROBABLE', score: 1 });
    expect(normalizeForMatch('Ação [ilegível] $\\frac{a}{b}$')).toBe('acao a b');
  });

  it('enunciado parecido é possível duplicata; assunto diferente não', () => {
    const similar = scoreDuplicate({ stem, alternatives }, { id: 'q2', stem: stem.replace('120 km', '150 km'), alternatives });
    expect(similar?.score).toBeGreaterThanOrEqual(0.55);
    expect(scoreDuplicate({ stem, alternatives }, { id: 'q3', stem: 'A fotossíntese ocorre nos cloroplastos das células vegetais e libera oxigênio.', alternatives: ['a', 'b'] })).toBeNull();
  });

  it('mesma prova, ano e número reforça; a mesma foto também', () => {
    const base = { stem, alternatives, institution: 'FUVEST', year: 2023, originalNumber: 12 };
    const byOrigin = scoreDuplicate(base, { id: 'q4', stem: `${stem} Considere a pista reta.`, alternatives, institution: 'fuvest', year: 2023, originalNumber: 12 });
    expect(byOrigin?.reasons).toContain('Mesma prova, ano e número');
    expect(byOrigin?.level).toBe('PROBABLE');
    const byPhoto = scoreDuplicate(base, { id: 'q5', stem: 'Texto totalmente diferente lido de outra forma pela IA.', alternatives: [], samePhoto: true });
    expect(byPhoto).toMatchObject({ level: 'PROBABLE', reasons: expect.arrayContaining(['Mesma foto já enviada']) });
  });

  it('ordena e limita; termos de busca são as palavras mais longas', () => {
    const ranked = rankDuplicates({ stem, alternatives }, [
      { id: 'a', stem: stem.replace('120 km', '150 km'), alternatives },
      { id: 'b', stem, alternatives, textHash: textHash(stem, alternatives) },
    ]);
    expect(ranked.map((r) => r.id)).toEqual(['b', 'a']);
    expect(searchTerms(stem)).toEqual(expect.arrayContaining(['velocidade', 'constante']));
  });
});

describe('Captura Inteligente — direitos de publicação', () => {
  it('prova oficial pode ser enviada para análise, com instituição e ano', () => {
    expect(checkPublication({ kind: 'ENEM', year: 2023 })).toEqual({ allowed: true, basis: 'OFFICIAL_EXAM' });
    expect(checkPublication({ kind: 'VESTIBULAR', institution: 'UNICAMP', year: 2022 })).toEqual({ allowed: true, basis: 'OFFICIAL_EXAM' });
    expect(checkPublication({ kind: 'VESTIBULAR', year: 2022 })).toMatchObject({ allowed: false });
    expect(checkPublication({ kind: 'ENEM' })).toMatchObject({ allowed: false, reason: /ano/ });
  });

  it('questão autoral exige autoria e autorização', () => {
    expect(checkPublication({ kind: 'AUTHORED', authorshipDeclared: true })).toMatchObject({ allowed: false, reason: /autorize/ });
    expect(checkPublication({ kind: 'AUTHORED', authorshipDeclared: true, licenseAccepted: true })).toEqual({ allowed: true, basis: 'AUTHORED_LICENSE' });
  });

  it.each(['BOOK', 'HANDOUT', 'SCHOOL', 'OTHER', 'UNKNOWN'] as const)('%s fica só no acervo privado', (kind) => {
    const check = checkPublication({ kind, details: 'Livro X', authorshipDeclared: true, licenseAccepted: true });
    expect(check).toMatchObject({ allowed: false, reason: expect.stringMatching(/acervo privado/) });
  });

  it('a origem é sempre descrita como declarada, sem selo oficial', () => {
    expect(describeSource({ kind: 'VESTIBULAR', institution: 'FUVEST', year: 2023, phase: '1ª fase', originalNumber: 12 })).toBe(
      'FUVEST 2023 · 1ª fase · questão 12 (origem declarada pelo aluno, não verificada)',
    );
  });
});

describe('Captura Inteligente — revisão da contribuição no Banco Multibancas', () => {
  it('a decisão do revisor vale para o pedido do aluno', async () => {
    const { contributionOutcome } = await import('../exam-bank/exam-bank.service');
    expect(contributionOutcome('PUBLISHED')).toBe('APPROVED');
    expect(contributionOutcome('REJECTED')).toBe('REJECTED');
    expect(contributionOutcome('DRAFT')).toBe('NEEDS_CORRECTION');
    expect(contributionOutcome('IN_REVIEW')).toBeNull();
  });
});
