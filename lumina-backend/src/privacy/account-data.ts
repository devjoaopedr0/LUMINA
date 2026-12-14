/**
 * O que acontece com cada tabela ligada a um usuário quando ele exclui a conta
 * e o que entra na cópia dos dados (LGPD, art. 18). O teste em
 * account-data.spec.ts falha se uma ligação nova com User não estiver aqui.
 *
 * A conta não some: ela fica anônima (sem nome, e-mail, senha nem login),
 * para que as respostas dadas nas turmas continuem nos relatórios do
 * professor, como "Aluno removido".
 *
 * - delete: apagado na exclusão.
 * - keep: mantido, ligado à conta anônima. Respostas de turma, cobranças
 *   (prazo fiscal) e conteúdo de grupos e turmas que outros usam.
 * - performance: desempenho de estudo. Mantido se o aluno estiver em turma
 *   ou instituição (os relatórios dependem dele); senão, apagado.
 * - custom: tratado à parte em account-deletion.service.ts.
 * - staff: só existe para professores e equipe, que não excluem a conta pelo app.
 */
export type DeletionRule = 'delete' | 'keep' | 'performance' | 'custom' | 'staff';

export interface UserLink {
  model: string;
  field: string;
  onDelete: DeletionRule;
  /** Entra na cópia dos dados da pessoa. Ligações em que ela é o alvo de outra pessoa ficam de fora. */
  exported: boolean;
  /** Filtro extra (por exemplo, só o que não é do acervo da plataforma). */
  where?: Record<string, unknown>;
}

export const USER_LINKS: UserLink[] = [
  // Simulado adaptativo: os passos antes das sessões.
  { model: 'AdaptiveSimulationStep', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'AdaptiveSimulationSession', field: 'userId', onDelete: 'delete', exported: true },
  // Só contagens de tokens, sem texto: ficam com a conta anônima para a conta de custo da IA.
  { model: 'AiUsageEvent', field: 'userId', onDelete: 'keep', exported: true },
  { model: 'AnswerKey', field: 'createdBy', onDelete: 'staff', exported: true },
  { model: 'AnswerKeyCheck', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'AnswerKeyVote', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'AnswerSheetBatch', field: 'scannedById', onDelete: 'staff', exported: false },
  { model: 'AnswerSheetCode', field: 'studentId', onDelete: 'keep', exported: true },
  { model: 'AnswerSheetSubmission', field: 'reviewedBy', onDelete: 'staff', exported: false },
  { model: 'AnswerSheetSubmission', field: 'studentId', onDelete: 'keep', exported: true },
  { model: 'AnswerSheetUpload', field: 'scannedById', onDelete: 'staff', exported: false },
  // A foto do cartão pode ter o nome escrito à mão: some a imagem, ficam as respostas.
  { model: 'AnswerSheetUpload', field: 'studentId', onDelete: 'custom', exported: true },
  { model: 'AuthSession', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'Class', field: 'coordinatorId', onDelete: 'staff', exported: false },
  { model: 'Class', field: 'createdBy', onDelete: 'staff', exported: false },
  { model: 'ClassMember', field: 'userId', onDelete: 'keep', exported: true },
  { model: 'ClassSessionParticipant', field: 'userId', onDelete: 'keep', exported: true },
  { model: 'ClassStudySession', field: 'openedById', onDelete: 'staff', exported: false },
  { model: 'ClassTeacher', field: 'userId', onDelete: 'staff', exported: false },
  // Captura Inteligente: denúncias feitas pela pessoa; a moderação é da equipe do banco.
  { model: 'ContentReport', field: 'reporterId', onDelete: 'delete', exported: true },
  { model: 'ContentReport', field: 'resolvedById', onDelete: 'staff', exported: false },
  // Beta: feedback enviado pela pessoa; quem tratou é da equipe.
  { model: 'Feedback', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'Feedback', field: 'handledById', onDelete: 'staff', exported: false },
  { model: 'EmailMessage', field: 'userId', onDelete: 'delete', exported: false },
  { model: 'EmailPreference', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'EmailVerificationCode', field: 'userId', onDelete: 'delete', exported: false },
  { model: 'ErrorNotebookEntry', field: 'userId', onDelete: 'delete', exported: true },
  // Apaga também versões, correção e revisões da redação (em cascata).
  { model: 'Essay', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'EssayAuditEvent', field: 'actorId', onDelete: 'keep', exported: false },
  { model: 'EssayCorrectionUsage', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'EssayFeedback', field: 'authorId', onDelete: 'staff', exported: false },
  { model: 'EssayLearningRecord', field: 'createdBy', onDelete: 'staff', exported: false },
  { model: 'EssayLearningRecord', field: 'validatedBy', onDelete: 'staff', exported: false },
  { model: 'EssayReview', field: 'evaluatorId', onDelete: 'staff', exported: false },
  { model: 'EssayReview', field: 'validatedBy', onDelete: 'staff', exported: false },
  { model: 'EssayReviewMessage', field: 'authorId', onDelete: 'keep', exported: true },
  { model: 'EssayScan', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'EssayTheme', field: 'createdBy', onDelete: 'keep', exported: true },
  { model: 'FlashcardReview', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'Flashcard', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'Formula', field: 'userId', onDelete: 'delete', exported: true, where: { isPlatform: false } },
  { model: 'GroupAnnouncement', field: 'authorId', onDelete: 'keep', exported: true },
  { model: 'GroupGoal', field: 'createdById', onDelete: 'keep', exported: true },
  { model: 'GroupMessage', field: 'authorId', onDelete: 'delete', exported: true },
  { model: 'GroupMessage', field: 'hiddenById', onDelete: 'keep', exported: false },
  { model: 'GroupReport', field: 'reporterId', onDelete: 'delete', exported: true },
  { model: 'GroupReport', field: 'resolvedById', onDelete: 'keep', exported: false },
  // Denúncias contra a pessoa: não entram na cópia, para não revelar quem denunciou.
  { model: 'GroupReport', field: 'targetUserId', onDelete: 'delete', exported: false },
  { model: 'GroupSessionParticipant', field: 'userId', onDelete: 'keep', exported: true },
  { model: 'GroupStudySession', field: 'openedById', onDelete: 'keep', exported: true },
  { model: 'LevelingPlan', field: 'createdById', onDelete: 'staff', exported: false },
  { model: 'LevelingPlan', field: 'studentId', onDelete: 'delete', exported: true },
  { model: 'Material', field: 'ownerId', onDelete: 'staff', exported: true },
  { model: 'MentalMathSession', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'NotebookCollection', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'Notification', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'PasswordResetToken', field: 'userId', onDelete: 'delete', exported: false },
  // Marcos de uso (sem texto livre): saem com a conta.
  { model: 'ProductEvent', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'PedagogicalAlert', field: 'teacherId', onDelete: 'staff', exported: false },
  { model: 'PendingUpload', field: 'userId', onDelete: 'delete', exported: false },
  { model: 'PlanUsage', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'PersonalGoal', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'Question', field: 'createdBy', onDelete: 'keep', exported: true },
  // Revisão do Banco Multibancas: só a equipe do banco revisa e edita.
  { model: 'Question', field: 'reviewedById', onDelete: 'staff', exported: false },
  { model: 'QuestionAttempt', field: 'userId', onDelete: 'performance', exported: true },
  // Pedido de publicação: some com a conta; a cópia já aprovada no banco fica (cedida à LUMINA).
  { model: 'QuestionContribution', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'QuestionContribution', field: 'reviewerId', onDelete: 'staff', exported: false },
  { model: 'QuestionRevision', field: 'authorId', onDelete: 'staff', exported: false },
  { model: 'QuestionScanResult', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'QuestionScanUpload', field: 'userId', onDelete: 'delete', exported: true },
  // Resoluções escritas pela pessoa e os votos dela.
  { model: 'QuestionSolution', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'QuestionSolution', field: 'moderatedById', onDelete: 'staff', exported: false },
  { model: 'QuestionSolutionVote', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'StudentExam', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'Repertoire', field: 'userId', onDelete: 'delete', exported: true, where: { isPlatform: false } },
  { model: 'ReportSnapshot', field: 'requestedById', onDelete: 'delete', exported: true },
  // Simulados pessoais somem; os das turmas ficam com o professor.
  { model: 'Simulation', field: 'createdBy', onDelete: 'custom', exported: true },
  { model: 'SimulationSubmission', field: 'userId', onDelete: 'keep', exported: true },
  { model: 'StudyGroup', field: 'ownerId', onDelete: 'custom', exported: true },
  { model: 'StudyGroupMember', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'StudySchedule', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'StudyTimeLog', field: 'userId', onDelete: 'performance', exported: true },
  // Cobranças: prazo fiscal.
  { model: 'Subscription', field: 'userId', onDelete: 'keep', exported: true },
  { model: 'TeacherProfile', field: 'userId', onDelete: 'staff', exported: true },
  { model: 'TopicMasteryHistory', field: 'userId', onDelete: 'performance', exported: true },
  { model: 'TopicMastery', field: 'userId', onDelete: 'performance', exported: true },
  { model: 'UserProfile', field: 'userId', onDelete: 'custom', exported: true },
  { model: 'UserQuestionProgress', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'UserVestibular', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'WhiteboardNote', field: 'userId', onDelete: 'delete', exported: true },
  { model: 'WorkspaceMember', field: 'userId', onDelete: 'keep', exported: true },
];

/** Campos que nunca saem na cópia: segredos, arquivos e dados de terceiros. */
export const EXPORT_HIDDEN_FIELDS = new Set(['passwordHash', 'tokenHash', 'codeHash', 'googleId', 'refs', 'sessionVersion']);

/** Nome do delegate do Prisma (`QuestionAttempt` → `questionAttempt`). */
export const delegateName = (model: string) => model[0].toLowerCase() + model.slice(1);

/** Prazo legal dos registros de acesso (Marco Civil da Internet, art. 15). */
export const ACCESS_LOG_RETENTION_DAYS = 183;

export const DELETE_CONFIRMATION = 'EXCLUIR';
