/** Matérias aceitas nas contas de professor. */
export const TEACHER_SUBJECTS = ['Língua Portuguesa', 'Literatura', 'Redação', 'Matemática', 'Física', 'Química', 'Biologia', 'História', 'Geografia', 'Filosofia', 'Sociologia', 'Inglês', 'Espanhol'];

/** Quantas matérias o professor pode marcar no cadastro. */
export const MAX_TEACHER_SUBJECTS = 5;

/** Todas as matérias do professor; contas antigas só têm a principal. */
export function teacherSubjectsOf(user: { teacherSubject?: string | null; teacherSubjects?: string[] | null } | null | undefined): string[] {
  if (!user) return [];
  if (user.teacherSubjects?.length) return user.teacherSubjects;
  return user.teacherSubject ? [user.teacherSubject] : [];
}
