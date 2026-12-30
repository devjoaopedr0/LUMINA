/**
 * Etapas do cadastro depois de criar a conta. A etapa fica em `users.signup_step`
 * para a pessoa retomar de onde parou, em qualquer aparelho; nulo = concluído.
 * Confirmar o e-mail vem antes de todas e já tem campo próprio (emailVerified).
 *
 * - Aluno: PLAN (pagamento obrigatório) → COURSE → TRACKS → UNIVERSITY
 * - Professor: SUBJECTS
 * - Instituição: INSTITUTION
 *
 * Mesma lista em lumina-app/src/lib/signup-flow.ts.
 */
export const SIGNUP_STEPS = ['PLAN', 'COURSE', 'TRACKS', 'UNIVERSITY', 'SUBJECTS', 'INSTITUTION'] as const;
export type SignupStep = (typeof SIGNUP_STEPS)[number];

/** Etapas do aluno que avançam por POST /signup/advance. */
export const STUDENT_STEPS = ['PLAN', 'COURSE', 'TRACKS', 'UNIVERSITY'] as const;
export type StudentStep = (typeof STUDENT_STEPS)[number];

/** A etapa seguinte à `step` no cadastro do aluno; nulo depois da última. */
export function nextStudentStep(step: StudentStep): StudentStep | null {
  return STUDENT_STEPS[STUDENT_STEPS.indexOf(step) + 1] ?? null;
}

/** Enquanto não escolheu o perfil de vez, dá para trocar (ex.: professor que entrou pelo Google). */
export function canSwitchProfile(step: string | null): boolean {
  return step === 'PLAN' || step === 'SUBJECTS' || step === 'INSTITUTION';
}

/** Etapa em que a conta nova começa. */
export function initialSignupStep(input: { accountType: string; institution: boolean; asInstitution: boolean; teacherSubjects: number }): SignupStep | null {
  if (input.institution) return null; // dados completos no próprio cadastro
  if (input.asInstitution) return 'INSTITUTION';
  if (input.accountType === 'TEACHER') return input.teacherSubjects ? null : 'SUBJECTS';
  return 'PLAN';
}
