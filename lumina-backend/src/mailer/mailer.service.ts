import { Injectable } from '@nestjs/common';
import { EmailService } from './email.service';

/**
 * E-mails com segredo (código de verificação e link de senha). Saem na hora,
 * sem passar pela fila: o segredo não é gravado no banco nem vai para o log.
 * Em desenvolvimento, sem provedor, o e-mail fica em `.email-preview/`.
 */
@Injectable()
export class MailerService {
  constructor(private readonly emails: EmailService) {}

  sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
    return this.emails.sendDirect('password_reset', to, {
      subject: 'Redefinição de senha da Lumina',
      preheader: 'O link vale por 30 minutos.',
      title: 'Redefinir sua senha',
      paragraphs: ['Recebemos um pedido para redefinir a senha da sua conta na Lumina.', 'O link vale por 30 minutos e só pode ser usado uma vez.'],
      cta: { label: 'Redefinir minha senha', url: resetUrl },
      note: 'Se você não pediu isso, ignore este e-mail: sua senha continua a mesma. Não encaminhe esta mensagem.',
    });
  }

  /** Pedido de teste grátis aprovado: link para criar a senha e entrar. */
  sendTrialAccessEmail(to: string, input: { firstName: string; accessUrl: string; accessUntil: Date; existingAccount?: boolean }): Promise<void> {
    const until = input.accessUntil.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    return this.emails.sendDirect('trial_access', to, {
      subject: 'Seu acesso de teste à Lumina está liberado',
      preheader: `Premium grátis até ${until}. ${input.existingAccount ? 'Entre para continuar.' : 'Crie sua senha para entrar.'}`,
      title: `${input.firstName}, seu teste começou`,
      paragraphs: [
        `Seu pedido foi aprovado: você tem o Premium da Lumina grátis até ${until}, sem cartão e sem cobrança no fim.`,
        ...(input.existingAccount
          ? ['Sua conta já existe: entre com este e-mail para continuar o cadastro de onde parou.']
          : [
              'Para entrar, crie sua senha pelo botão abaixo. Seu login é este e-mail.',
              'O link vale por 7 dias e só pode ser usado uma vez. Se ele vencer, use "Esqueceu a senha?" na tela de login.',
            ]),
      ],
      cta: { label: input.existingAccount ? 'Entrar na Lumina' : 'Criar minha senha', url: input.accessUrl },
      note: 'Se você não pediu um teste na Lumina, ignore este e-mail. Não encaminhe esta mensagem.',
    });
  }

  /**
   * Feedback do botão "Enviar feedback", para a caixa da equipe (FEEDBACK_EMAIL_TO).
   * Não fica no banco: responder o e-mail responde direto a quem mandou.
   */
  sendFeedbackEmail(to: string, input: { kind: string; message: string; page: string | null; author: { name: string | null; email: string; accountType: string } }): Promise<void> {
    const who = input.author.name ? `${input.author.name} (${input.author.email})` : input.author.email;
    const firstLine = input.message.split('\n')[0].slice(0, 80);
    return this.emails.sendDirect('feedback', to, {
      subject: `[Feedback · ${input.kind}] ${firstLine}`,
      preheader: `De ${who}`,
      title: `Feedback: ${input.kind}`,
      paragraphs: input.message.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean),
      facts: [
        { label: 'De', value: who },
        { label: 'Perfil', value: input.author.accountType },
        { label: 'Tela', value: input.page ?? '—' },
      ],
      note: 'Responda este e-mail para falar direto com quem mandou.',
    }, input.author.email);
  }

  sendVerificationCodeEmail(to: string, code: string): Promise<void> {
    return this.emails.sendDirect('email_verification', to, {
      subject: 'Confirme seu e-mail na Lumina',
      preheader: 'Use o código para concluir o seu cadastro.',
      title: 'Confirme seu e-mail',
      paragraphs: ['Para concluir seu cadastro na Lumina, digite este código:'],
      code,
      note: 'O código vale por 15 minutos e só pode ser usado uma vez. Se você não criou uma conta na Lumina, ignore este e-mail.',
    });
  }
}
