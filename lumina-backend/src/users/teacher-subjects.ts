/**
 * Matérias do professor: pode lecionar mais de uma. `teacher_profiles.subject`
 * guarda a principal (a primeira) e `subjects` a lista toda; contas antigas só
 * têm `subject`.
 */
export const TEACHER_SUBJECTS = ['Língua Portuguesa', 'Literatura', 'Redação', 'Matemática', 'Física', 'Química', 'Biologia', 'História', 'Geografia', 'Filosofia', 'Sociologia', 'Inglês', 'Espanhol'] as const;
export const MAX_TEACHER_SUBJECTS = 5;

/** Junta a matéria única (formato antigo) com a lista, sem repetir. */
export function mergeTeacherSubjects(one: string | null | undefined, many: readonly string[] | null | undefined): string[] {
  return [...new Set([one, ...(many ?? [])].map((s) => s?.trim()).filter((s): s is string => Boolean(s)))];
}

export function teacherSubjectsOf(profile: { subject: string; subjects?: string[] | null } | null | undefined): string[] {
  if (!profile) return [];
  return profile.subjects?.length ? profile.subjects : [profile.subject];
}

/** Compara sem diferenciar maiúsculas. */
export function teachesSubject(profile: { subject: string; subjects?: string[] | null } | null | undefined, subject: string): boolean {
  const target = subject.toLocaleLowerCase('pt-BR');
  return teacherSubjectsOf(profile).some((s) => s.toLocaleLowerCase('pt-BR') === target);
}
