import { SetMetadata } from '@nestjs/common';

export const ALLOW_DURING_SIGNUP = 'lumina:allow-during-signup';

/**
 * Rota liberada para quem ainda não concluiu o cadastro (users.signup_step).
 * Todas as outras rotas autenticadas respondem 403: o pagamento é obrigatório
 * para o aluno entrar, e esconder as telas no app não bastaria.
 */
export const AllowDuringSignup = () => SetMetadata(ALLOW_DURING_SIGNUP, true);
