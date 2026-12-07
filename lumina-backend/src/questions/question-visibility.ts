/**
 * Quais questões chegam ao aluno (docs/BANCO_MULTIBANCAS.md).
 *
 * - Só PUBLISHED: rascunho, revisão, rejeitada e arquivada ficam com a equipe.
 * - Subitem nunca aparece sozinho: vem dentro da questão-mãe.
 * - Simulados, listas e prova guardam uma cópia com a posição correta e usam
 *   cartão-resposta de alternativas: só múltipla escolha.
 * - O nivelamento conta acertos sozinho: só formatos corrigidos automaticamente.
 */
import { Prisma, QuestionStatus, QuestionType } from '@prisma/client';
import { AUTO_GRADED_TYPES } from './question-formats';

export const PUBLISHED_QUESTION = { status: QuestionStatus.PUBLISHED, parentId: null } satisfies Prisma.QuestionWhereInput;

export const PUBLISHED_ALTERNATIVE_QUESTION = { ...PUBLISHED_QUESTION, type: QuestionType.MULTIPLE_CHOICE } satisfies Prisma.QuestionWhereInput;

export const PUBLISHED_AUTO_GRADED_QUESTION = { ...PUBLISHED_QUESTION, type: { in: AUTO_GRADED_TYPES } } satisfies Prisma.QuestionWhereInput;
