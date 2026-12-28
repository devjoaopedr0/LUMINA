import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QuestionAnswerStatus, QuestionDifficulty, QuestionSourceType, QuestionStatus, QuestionType } from '@prisma/client';
import { ErrorNotebookEntryDto } from './error-notebook.dto';
import type { EnemItemStats } from '../enem-item-stats/enem-item-stats';

/**
 * Formato público de uma questão. As alternativas vêm SEM marcar a correta
 * (isCorrect nunca é exposto aqui) — quem responde só descobre a correta ao
 * enviar uma tentativa (POST /questions/:id/attempt). Quem edita (autor) usa
 * ?includeAnswer=true, que inclui isCorrect nas alternativas.
 */
export class QuestionAlternativeDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  text: string;

  @ApiProperty({ description: 'Posição da alternativa (1 = A, 2 = B, ...).' })
  position: number;

  @ApiPropertyOptional({
    description: 'Apenas na visão de autor (?includeAnswer=true): marca a alternativa correta.',
  })
  isCorrect?: boolean;

  @ApiPropertyOptional({
    description:
      'Apenas na visão de autor (?includeAnswer=true) e no resultado da tentativa: por que esta alternativa está errada. Nunca sai na visão de responder, porque revelaria o gabarito.',
  })
  explanation?: string | null;
}

/** Progresso do aluno em uma questão — o que ele já fez nela. Vai junto da
 * listagem para a interface mostrar o estado real (respondida, favorita,
 * marcada para revisão) sem uma segunda chamada por questão. */
export class QuestionUserProgressDto {
  @ApiProperty({ description: 'Quantas vezes o aluno respondeu a esta questão.' })
  attempts: number;

  @ApiProperty({ description: 'Respostas corretas do aluno.' })
  correctAttempts: number;

  @ApiProperty({ description: 'Respostas erradas do aluno.' })
  incorrectAttempts: number;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastAttemptAt: Date | null;

  @ApiProperty()
  isFavorite: boolean;

  @ApiProperty({ description: 'O aluno marcou esta questão para revisar.' })
  markedForReview: boolean;
}

export class QuestionStatsDto {
  @ApiProperty({ description: 'Total de respostas registradas na questão.' })
  attempts: number;

  @ApiProperty({ description: 'Respostas corretas.' })
  correct: number;

  @ApiProperty({ description: 'Percentual de acerto arredondado (0-100).' })
  accuracyPercent: number;
}

/** Imagem da questão, servida por GET /questions/:id/assets/:assetId. */
export class QuestionAssetDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ description: 'Texto alternativo (acessibilidade).' })
  alt: string;

  @ApiProperty({ description: 'FIGURE (figura do enunciado) ou ORIGINAL_PAGE (foto original da captura).' })
  kind: string;

  @ApiProperty({ description: 'Caminho relativo à API.' })
  url: string;
}

/** O que o aluno precisa para responder os formatos sem alternativas. Nunca traz o gabarito. */
export class QuestionFormatDto {
  @ApiPropertyOptional({ description: 'Verdadeiro ou falso: afirmações, sem a marcação.' })
  statements?: { label: string; text: string }[];

  @ApiPropertyOptional({ description: 'Somatório: proposições e seus valores (01, 02, 04…).' })
  propositions?: { value: number; text: string }[];

  @ApiPropertyOptional({ nullable: true, description: 'Resposta numérica: unidade esperada.' })
  unit?: string | null;

  @ApiPropertyOptional({ description: 'Redação: tema.' })
  theme?: string;

  @ApiPropertyOptional({ nullable: true })
  instructions?: string | null;
}

/** De onde a questão veio: banca, exame, edição, aplicação, fase, caderno. */
export class QuestionProvenanceDto {
  @ApiProperty({ enum: ['OFFICIAL', 'AUTHORED', 'LICENSED', 'CONTRIBUTION', 'GENERATED', 'IMPORTED'] })
  origin: string;

  @ApiProperty({ example: 'Questão oficial' })
  originLabel: string;

  @ApiProperty({ nullable: true })
  board: { id: string; name: string; shortName: string } | null;

  @ApiProperty({ nullable: true })
  series: { id: string; name: string } | null;

  @ApiProperty({ nullable: true })
  edition: { id: string; name: string; year: number | null } | null;

  @ApiProperty({ nullable: true })
  application: string | null;

  @ApiProperty({ nullable: true })
  phase: string | null;

  @ApiProperty({ nullable: true })
  paperId: string | null;

  @ApiProperty({ nullable: true })
  booklet: string | null;

  @ApiProperty({ nullable: true })
  language: string | null;

  @ApiProperty({ nullable: true })
  originalNumber: number | null;

  @ApiProperty({ nullable: true })
  page: number | null;

  @ApiProperty({ nullable: true })
  sourceUrl: string | null;

  @ApiProperty({ nullable: true })
  license: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Origem declarada por um aluno (não verificada).' })
  declared: string | null;
}

export class QuestionResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: QuestionType, description: 'Formato da questão.' })
  type: QuestionType;

  @ApiProperty({ example: 'Múltipla escolha' })
  typeLabel: string;

  @ApiProperty({ enum: QuestionStatus, description: 'Publicação. O aluno só recebe PUBLISHED.' })
  status: QuestionStatus;

  @ApiProperty({ enum: QuestionAnswerStatus, description: 'Situação do gabarito (oficial, revisado, não verificado, contestado).' })
  answerStatus: QuestionAnswerStatus;

  @ApiPropertyOptional({ type: () => QuestionFormatDto, nullable: true })
  format?: QuestionFormatDto | null;

  @ApiPropertyOptional({ description: 'Gabarito estruturado dos formatos sem alternativas. Só na visão de autor.' })
  answerData?: unknown;

  @ApiPropertyOptional({ type: () => QuestionProvenanceDto })
  provenance?: QuestionProvenanceDto;

  @ApiPropertyOptional({ type: () => [QuestionAssetDto] })
  assets?: QuestionAssetDto[];

  @ApiPropertyOptional({ nullable: true, description: 'Rótulo do subitem (a, b, c…).' })
  partLabel?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Texto-base da questão-mãe, quando esta é um subitem.' })
  parent?: { id: string; stem: string; assets: QuestionAssetDto[] } | null;

  @ApiPropertyOptional({ type: () => [QuestionResponseDto], description: 'Subitens, quando a questão tem.' })
  parts?: QuestionResponseDto[];

  @ApiProperty({ enum: QuestionSourceType })
  sourceType: QuestionSourceType;

  @ApiProperty()
  sourceName: string;

  @ApiPropertyOptional({ description: 'Identificador oficial da questão na fonte.' })
  sourceId?: string | null;

  @ApiProperty()
  subject: string;

  @ApiProperty()
  topic: string;

  @ApiPropertyOptional({ description: 'UUID da disciplina (quando classificada).' })
  subjectId?: string | null;

  @ApiPropertyOptional({ description: 'UUID do assunto (quando classificado).' })
  topicId?: string | null;

  @ApiPropertyOptional({ description: 'UUID da prova (quando associada).' })
  examId?: string | null;

  @ApiProperty({ enum: QuestionDifficulty })
  difficulty: QuestionDifficulty;

  @ApiProperty()
  exam: string;

  @ApiProperty({ nullable: true })
  year: number | null;

  @ApiProperty({ nullable: true })
  examNumber: number | null;

  @ApiProperty()
  stem: string;

  @ApiPropertyOptional({ description: 'Gabarito comentado / explicação.' })
  explanation?: string | null;

  @ApiPropertyOptional({
    type: () => QuestionStatsDto,
    description: 'Estatísticas agregadas de acerto da questão (null enquanto não houver respostas).',
  })
  stats?: QuestionStatsDto | null;

  @ApiPropertyOptional({ description: 'URL de imagem de apoio.' })
  imageUrl?: string | null;

  @ApiPropertyOptional({ description: 'PDF e página oficiais de origem quando identificados na importação.' })
  sourcePdf?: { url: string; page: number } | null;

  @ApiPropertyOptional({
    description:
      'Habilidade da Matriz de Referência do ENEM. origin AI = sugestão automática pendente até validated; MANUAL = professor/gestão; INEP = oficial, dos microdados.',
  })
  enemSkill?: { code: string; area: string; competency: number; text: string; origin: string | null; validated: boolean; note: string | null } | null;

  @ApiPropertyOptional({
    description:
      'true se o usuário autenticado pode editar/excluir esta questão (dono do workspace pessoal ou admin do banco).',
  })
  canManage?: boolean;

  @ApiProperty({ type: () => [QuestionAlternativeDto] })
  alternatives: QuestionAlternativeDto[];

  @ApiPropertyOptional({
    type: () => QuestionUserProgressDto,
    description: 'Progresso do aluno autenticado nesta questão (null se ele ainda não interagiu com ela).',
  })
  progress?: QuestionUserProgressDto | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class PaginatedQuestionsDto {
  @ApiProperty({ type: () => [QuestionResponseDto] })
  items: QuestionResponseDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  totalPages: number;

  @ApiProperty()
  limit: number;

  @ApiPropertyOptional({
    description:
      'true se o usuário autenticado pode gerenciar o banco de questões central (ex: admin interno).',
  })
  canManageBank?: boolean;
}

export class AttemptResultDto {
  @ApiProperty({ format: 'uuid', description: 'Id da tentativa registrada (o quadro branco da questão se liga a ela).' })
  attemptId: string;

  @ApiProperty({ description: 'true se a alternativa escolhida é a correta.' })
  isCorrect: boolean;

  @ApiProperty({ nullable: true, description: 'Posição da alternativa escolhida (só múltipla escolha).' })
  selectedPosition: number | null;

  @ApiProperty({ nullable: true, description: 'Posição da alternativa correta (só múltipla escolha).' })
  correctPosition: number | null;

  @ApiPropertyOptional({ enum: QuestionType })
  type?: QuestionType;

  @ApiPropertyOptional({ nullable: true, description: 'Nota de 0 a 1. Nula na discursiva até a autoavaliação.' })
  score?: number | null;

  @ApiPropertyOptional({ description: 'Gabarito do formato, entregue depois da resposta.' })
  expected?: unknown;

  @ApiPropertyOptional({ description: 'true na discursiva: o aluno compara com a resposta esperada e se avalia.' })
  needsSelfAssessment?: boolean;

  @ApiPropertyOptional({
    type: () => [AlternativeFeedbackDto],
    description:
      'Explicação por alternativa, quando o autor da questão as escreveu. Só existe depois de responder: é aqui que o aluno descobre por que cada alternativa errada está errada.',
  })
  explanations?: AlternativeFeedbackDto[];

  @ApiPropertyOptional({
    type: () => QuestionStatsDto,
    description: 'Estatísticas agregadas de acerto da questão, já contando esta tentativa.',
  })
  stats?: QuestionStatsDto | null;

  @ApiPropertyOptional({ nullable: true, description: 'Como os participantes do ENEM responderam a questão (microdados do Inep). Null quando não há dados.' })
  enemStats?: EnemItemStats | null;

  @ApiPropertyOptional({
    type: () => ErrorNotebookEntryDto,
    nullable: true,
    description:
      'Estado da questão no caderno de erros depois desta tentativa. Errar cria ou reabre a entrada; acertar evolui uma entrada existente e devolve null quando a questão não está no caderno.',
  })
  errorNotebook?: ErrorNotebookEntryDto | null;
}

/** Explicação de uma alternativa, entregue só depois da resposta. */
export class AlternativeFeedbackDto {
  @ApiProperty({ description: 'Posição da alternativa (1 = A, 2 = B, ...).' })
  position: number;

  @ApiProperty()
  text: string;

  @ApiProperty()
  isCorrect: boolean;

  @ApiProperty({ description: 'true se foi a alternativa escolhida pelo aluno.' })
  selected: boolean;

  @ApiProperty({ description: 'Por que esta alternativa está errada (texto do autor da questão).' })
  explanation: string;
}

export class SimilarQuestionsDto {
  @ApiProperty({ type: () => [QuestionResponseDto] })
  items: QuestionResponseDto[];

  @ApiProperty({ example: 5, description: 'Limite efetivo aplicado.' })
  limit: number;
}
