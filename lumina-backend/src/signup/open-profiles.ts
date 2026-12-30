import { ForbiddenException } from '@nestjs/common';

export const SIGNUP_PROFILES = ['STUDENT', 'TEACHER', 'INSTITUTION'] as const;
export type SignupProfile = (typeof SIGNUP_PROFILES)[number];

/**
 * Quem pode se inscrever. Decidido em 28/12/2026: por enquanto, só alunos.
 * Este é o único lugar da regra: a API recusa os outros perfis e o app pergunta
 * a lista (GET /public/signup-profiles) para saber o que mostrar.
 *
 * Professor só existe por convite de instituição ou, no futuro, pelo marketplace;
 * não deve voltar a se inscrever sozinho. Para reabrir a inscrição de instituições:
 * SIGNUP_OPEN_PROFILES=STUDENT,INSTITUTION e reiniciar a API.
 * Não afeta contas que já existem nem convites de instituição.
 */
export function openSignupProfiles(): SignupProfile[] {
  const listed = (process.env.SIGNUP_OPEN_PROFILES ?? '').split(',').map((item) => item.trim().toUpperCase());
  return SIGNUP_PROFILES.filter((profile) => profile === 'STUDENT' || listed.includes(profile));
}

export function assertSignupOpen(profile: SignupProfile): void {
  if (!openSignupProfiles().includes(profile)) throw new ForbiddenException('Por enquanto, só alunos podem se inscrever na Lumina.');
}
