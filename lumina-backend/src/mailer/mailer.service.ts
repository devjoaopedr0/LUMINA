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
