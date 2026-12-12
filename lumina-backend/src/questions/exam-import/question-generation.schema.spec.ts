import { describe, expect, it } from 'vitest';
import { generationPrompt, parseGenerated, parseVerification, rejection, topicTrends } from './question-generation.schema';

describe('assuntos mais cobrados', () => {
  it('agrupa por disciplina e assunto, do mais cobrado ao menos', () => {
    const result = topicTrends([
      { year: 2024, subject: 'Física', topic: 'Cinemática' },
      { year: 2023, subject: 'Física', topic: 'Cinemática' },
      { year: 2024, subject: 'Física', topic: 'Óptica' },
      { year: 2022, subject: 'Química', topic: '' },
    ]);
    expect(result.total).toBe(4);
    expect(result.years).toEqual([2024, 2023, 2022]);
    expect(result.subjects[0]).toMatchObject({ subject: 'Física', count: 3, share: 0.75 });
    expect(result.subjects[0].topics[0]).toEqual({ topic: 'Cinemática', count: 2, share: 0.667, years: [2024, 2023] });
    expect(result.subjects[1].topics[0].topic).toBe('Sem assunto');
  });
});

const good = {
  enunciado: 'Um ciclista percorre 30 km em 1,5 h. Qual é a velocidade média dele, em km/h?',
  alternativas: ['A) 15', '20', '25', '30', '45'],
  correta: 'b',
  resolucao: 'A velocidade média é a distância dividida pelo tempo: 30 / 1,5 = 20 km/h.',
  assunto: 'Cinemática',
  dificuldade: 'FACIL',
};

describe('questões geradas', () => {
  it('confere o formato e descarta a que vem com defeito', () => {
    const raw = JSON.stringify({
      questoes: [
        good,
        { ...good, alternativas: ['1', '2', '3'] },
        { ...good, correta: '' },
        { ...good, enunciado: `${good.enunciado} Esta é uma previsão para a prova.` },
        { ...good, alternativas: ['1', '1', '2', '3', '4'] },
      ],
    });
    const { questions, discarded } = parseGenerated(raw, 5);
    expect(questions).toHaveLength(1);
    expect(questions[0]).toMatchObject({ correct: 2, difficulty: 'FACIL', topic: 'Cinemática' });
    expect(questions[0].alternatives[0]).toBe('15');
    expect(discarded).toHaveLength(4);
    expect(discarded.join(' ')).toMatch(/previsão/);
  });

  it('o pedido trata as provas reais como referência de estilo, nunca como fonte', () => {
    const prompt = generationPrompt({
      examName: 'FUVEST', subject: 'Física', topic: null, difficulty: null, count: 2, alternatives: 5,
      examples: [{ stem: 'Questão real', alternatives: ['a', 'b'] }],
    });
    expect(prompt).toContain('no estilo do exame FUVEST');
    expect(prompt).toContain('referência de estilo, NÃO copiar');
    expect(prompt).toContain('variada');
  });
});

describe('conferência antes de publicar', () => {
  const [q] = parseGenerated(JSON.stringify({ questoes: [good] }), 5).questions;

  it('publica só quando a segunda leitura chega à mesma resposta, sem defeito e sem cópia', () => {
    expect(rejection(q, parseVerification('{"resposta": "B", "confianca": 0.9, "defeito": null}'), 0.1)).toBeNull();
    expect(rejection(q, parseVerification('{"resposta": "C", "confianca": 0.9, "defeito": null}'), 0.1)).toMatch(/marcou C/);
    expect(rejection(q, parseVerification('{"resposta": "B", "confianca": 0.9, "defeito": "duas corretas"}'), 0.1)).toMatch(/defeito/);
    expect(rejection(q, parseVerification('{"resposta": "B", "confianca": 0.4, "defeito": "nenhum"}'), 0.1)).toMatch(/segura/);
    expect(rejection(q, parseVerification('{"resposta": "B", "confianca": 0.9}'), 0.6)).toMatch(/parecida demais/);
    expect(rejection(q, parseVerification('não é json'), 0)).toMatch(/defeito/);
  });
});
