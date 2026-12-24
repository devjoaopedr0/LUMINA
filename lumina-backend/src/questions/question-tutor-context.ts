/**
 * Contexto que a LuminIA recebe quando o aluno pede ajuda em uma questão.
 *
 * Função pura: não consulta o banco nem chama a IA. O serviço busca a questão
 * acessível e a última tentativa; aqui só montamos o texto que entra como
 * mensagem de sistema. A regra central é não entregar o gabarito antes de o
 * aluno responder — o contexto muda de instrução depois da tentativa.
 */

import type { QuestionType } from '@prisma/client';
import { QUESTION_TYPE_LABEL, describeAnswer, describeResponse, parseAnswerData, type AnswerData } from './question-formats';

export interface TutorQuestion {
  /** Formato (Banco Multibancas). Sem valor = múltipla escolha. */
  type?: QuestionType;
  answerData?: unknown;
  subject: string;
  topic: string;
  exam: string;
  year: number | null;
  difficulty: string;
  stem: string;
  /** Texto-base da questão-mãe, quando esta é um subitem. */
  parentStem?: string | null;
  imageUrl?: string | null;
  explanation: string | null;
  alternatives: {
    text: string;
    position: number;
    isCorrect: boolean;
    explanation: string | null;
  }[];
}

export interface TutorAttempt {
  /** Nula nos formatos sem alternativas. */
  selectedPosition: number | null;
  isCorrect: boolean;
  response?: unknown;
}

/** Resposta cadastrada de um formato sem alternativas; null na múltipla escolha ou se estiver inválida. */
function answerOf(question: TutorQuestion): AnswerData | null {
  if (!question.type || question.type === 'MULTIPLE_CHOICE') return null;
  try {
    return parseAnswerData(question.type, question.answerData);
  } catch {
    return null;
  }
}

/** Itens do formato sem a resposta (V/F e somatório), para o aluno que ainda não respondeu. */
function formatItems(answer: AnswerData): string[] {
  if (answer.kind === 'TRUE_FALSE') return ['Afirmações (o aluno marca V ou F em cada uma):', ...answer.statements.map((s) => `${s.label}) ${s.text}`)];
  if (answer.kind === 'SUMMATION') return ['Proposições (o aluno soma os números das corretas):', ...answer.propositions.map((p) => `${String(p.value).padStart(2, '0')}) ${p.text}`)];
  if (answer.kind === 'NUMERIC') return [`O aluno responde com um número${answer.unit ? ` (unidade: ${answer.unit})` : ''}.`];
  if (answer.kind === 'SHORT_TEXT') return ['O aluno responde com uma palavra ou expressão curta.'];
  if (answer.kind === 'DISCURSIVE') return ['Questão discursiva: o aluno escreve a resolução.'];
  return ['Proposta de redação.'];
}

/** `DIRECT` explica; `SOCRATIC` conduz o aluno por perguntas e pistas. */
export type TutorMode = 'DIRECT' | 'SOCRATIC';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export function tutorPositionLetter(position: number): string {
  return LETTERS[position - 1] ?? '?';
}

function alternativesBlock(question: TutorQuestion, revealAnswer: boolean): string[] {
  const ordered = [...question.alternatives].sort((a, b) => a.position - b.position);
  return ordered.map((alternative) => {
    const correct = revealAnswer && alternative.isCorrect ? ' (correta)' : '';
    return `${tutorPositionLetter(alternative.position)}) ${alternative.text}${correct}`;
  });
}

/**
 * Monta o contexto em duas partes: os dados da questão e a instrução de como
 * usá-los. Sem tentativa registrada, nem a alternativa correta nem o
 * comentário do gabarito entram no texto — assim a IA não vaza a resposta por
 * acidente ao reformular o enunciado.
 */
export function buildQuestionTutorContext(
  question: TutorQuestion,
  attempt: TutorAttempt | null,
  mode: TutorMode = 'DIRECT',
): string {
  const answered = attempt !== null;
  const format = answerOf(question);
  const lines = [
    'CONTEXTO DA QUESTÃO (dados do sistema; use somente o que está aqui e não invente):',
    `Disciplina: ${question.subject}`,
    question.topic ? `Assunto: ${question.topic}` : null,
    question.exam
      ? `Prova: ${question.exam}${question.year ? ` (${question.year})` : ''}`
      : null,
    `Dificuldade: ${question.difficulty}`,
    format && question.type ? `Formato: ${QUESTION_TYPE_LABEL[question.type]}` : null,
    question.parentStem?.trim() ? `Texto-base da questão:\n${question.parentStem.trim()}` : null,
    `Enunciado:\n${question.stem}`,
    ...(format ? formatItems(format) : ['Alternativas:', ...alternativesBlock(question, answered)]),
  ].filter((line): line is string => line !== null);

  if (question.imageUrl) {
    lines.push(
      'A questão tem uma imagem que o aluno vê na tela. Você não recebeu a imagem: não invente detalhes visuais; se a resposta depender dela, diga o que o aluno precisa observar.',
    );
  }

  if (!answered) {
    lines.push(
      '',
      mode === 'SOCRATIC'
        ? [
            'O aluno ainda não respondeu esta questão. NÃO diga qual alternativa é a correta, não confirme a escolha dele e não use o comentário do gabarito.',
            'Estamos no modo socrático: ainda não entregue a explicação nem elimine alternativas por ele. Faça uma pergunta de diagnóstico sobre o que o enunciado pede e o que ele já tentou.',
          ].join('\n')
        : 'O aluno ainda não respondeu esta questão. NÃO diga qual alternativa é a correta, não confirme a escolha dele e não use o comentário do gabarito. Ajude com o raciocínio: destaque o que o enunciado pede, o conceito envolvido e como eliminar distratores.',
    );
    return lines.join('\n');
  }

  if (format) {
    lines.push(
      '',
      'O aluno já respondeu esta questão.',
      `Resposta correta: ${describeAnswer(format)}`,
      `Resposta do aluno: ${describeResponse(attempt.response)}`,
      format.kind === 'DISCURSIVE'
        ? 'Resultado: discursiva, avaliada pelo próprio aluno; compare a resolução dele com a resposta esperada.'
        : `Resultado: ${attempt.isCorrect ? 'acertou' : 'errou'}.`,
    );
    if (question.explanation?.trim()) lines.push(`Comentário do gabarito: ${question.explanation.trim()}`);
    return lines.join('\n');
  }

  const correct = question.alternatives.find((alternative) => alternative.isCorrect);
  const selected = question.alternatives.find(
    (alternative) => alternative.position === attempt.selectedPosition,
  );

  lines.push('', 'O aluno já respondeu esta questão.');
  if (correct) {
    lines.push(
      `Alternativa correta: ${tutorPositionLetter(correct.position)}) ${correct.text}`,
    );
  }
  lines.push(
    selected
      ? `Alternativa marcada pelo aluno: ${tutorPositionLetter(selected.position)}) ${selected.text}`
      : `Alternativa marcada pelo aluno: posição ${attempt.selectedPosition}`,
    `Resultado: ${attempt.isCorrect ? 'acertou' : 'errou'}.`,
  );

  if (question.explanation?.trim()) {
    lines.push(`Comentário do gabarito: ${question.explanation.trim()}`);
  }

  const explained = question.alternatives
    .filter((alternative) => alternative.explanation?.trim())
    .sort((a, b) => a.position - b.position);
  if (explained.length > 0) {
    lines.push('Comentários por alternativa:');
    for (const alternative of explained) {
      lines.push(
        `${tutorPositionLetter(alternative.position)}) ${alternative.explanation?.trim()}`,
      );
    }
  }

  lines.push(
    '',
    mode === 'SOCRATIC'
      ? attempt.isCorrect
        ? 'O aluno acertou. Não repita a resolução pronta: peça que ele explique com as próprias palavras por que a alternativa correta funciona. Use o comentário do gabarito apenas para conferir a explicação dele.'
        : 'O aluno errou. Não entregue a resolução pronta: pergunte em qual passo ele chegou à alternativa marcada e ofereça uma pista sobre o ponto em que o raciocínio tropeçou. Só avance depois que ele tentar reformular.'
      : attempt.isCorrect
        ? 'Explique por que a resposta do aluno está correta e reforce o conceito. Termine com uma forma rápida de fixar o aprendizado.'
        : 'Mostre onde o raciocínio do aluno tropeçou, sem julgamento, e explique o caminho até a alternativa correta. Termine com um próximo passo pequeno.',
  );

  return lines.join('\n');
}
