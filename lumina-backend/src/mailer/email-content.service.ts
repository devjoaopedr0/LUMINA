import { Injectable } from '@nestjs/common';
import { BillingCycle, PlanTier, Subscription, SubscriptionSource, SubscriptionStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { brtDayEnd, brtDayStart } from '../notifications/notification-rules';
import { cardDetails, chargeCentsOf, isYearlyCommitment, YEARLY_CHARGES } from '../plans/card-subscription';
import { EntitlementsService } from '../plans/entitlements.service';
import { EmailKind, EmailRefs } from './email-catalog';
import { EmailService } from './email.service';
import { EmailContent, greeting } from './email-template';
import { WeeklyNumbers, hasEnoughForSummary, weeklyFacts } from './weekly-summary';

export const DAY_MS = 24 * 3600_000;

export interface EmailRecipient {
  id: string;
  firstName: string | null;
  lastLogin: Date | null;
}

const date = (value: Date) => value.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Monta cada mensagem NA HORA do envio, com os dados do momento. Devolve null
 * quando ela deixou de fazer sentido (revisão já feita, pagamento já
 * resolvido, aluno que voltou): aí nada é enviado.
 */
@Injectable()
export class EmailContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: EmailService,
    private readonly entitlements: EntitlementsService,
  ) {}

  async build(kind: EmailKind, user: EmailRecipient, refs: EmailRefs, now = new Date()): Promise<EmailContent | null> {
    const hello = greeting(user.firstName);
    const cta = (label: string, path: string) => ({ label, url: this.emails.link(path) });

    switch (kind) {
      case 'welcome':
        return this.welcome(user.id, hello);
      case 'password_changed':
        return {
          subject: 'A senha da sua conta foi alterada',
          preheader: 'Se foi você, não precisa fazer nada.',
          title: 'Sua senha foi alterada',
          paragraphs: [hello, `A senha da sua conta na Lumina foi definida ou alterada em ${date(refs.at ? new Date(refs.at) : now)}.`, 'Se foi você, não precisa fazer nada.'],
          cta: cta('Não fui eu: redefinir a senha', '/esqueci-senha'),
          note: 'A Lumina nunca pede sua senha por e-mail.',
        };
      case 'google_linked':
        return {
          subject: 'Login com Google adicionado à sua conta',
          preheader: 'Sua conta agora também aceita entrar com o Google.',
          title: 'Login com Google adicionado',
          paragraphs: [hello, 'Uma conta Google com este mesmo e-mail foi conectada à sua conta na Lumina e já pode ser usada para entrar.', 'Se não foi você, proteja sua conta Google e fale com o nosso suporte.'],
        };
      case 'diagnostic_completed':
        return {
          subject: 'Agora você tem um ponto de partida.',
          preheader: 'Seu diagnóstico foi concluído.',
          title: 'Você tem um ponto de partida',
          paragraphs: [hello, 'Seu diagnóstico foi concluído. As suas respostas já fazem parte do mapa de domínio, que mostra o que você já sabe e o que vale estudar a seguir.', 'É um começo, não uma nota: o mapa muda conforme você estuda.'],
          cta: cta('Ver meu mapa de domínio', '/app/dominio'),
        };
      case 'study_plan_generated': {
        const schedule = await this.prisma.studySchedule.findFirst({ where: { userId: user.id, status: 'ACTIVE' }, select: { id: true } });
        if (!schedule) return null;
        return {
          subject: 'Seu plano de estudos está pronto.',
          preheader: 'Veja por onde começar.',
          title: 'Seu plano está pronto',
          paragraphs: [hello, 'Seu plano de estudos foi criado com os dias, o tempo e as matérias que você escolheu.', 'Abra o cronograma para ver a sua primeira atividade. O plano se ajusta ao seu ritmo.'],
          cta: cta('Abrir meu cronograma', '/app/cronograma'),
        };
      }
      case 'review_reminder':
        return this.reviewReminder(user.id, hello, now);
      case 'weekly_summary':
        return this.weeklySummary(user.id, hello, refs, now);
      case 'reengagement': {
        const last = await this.lastActivity(user);
        if (!last || now.getTime() - last.getTime() < 7 * DAY_MS) return null;
        return {
          subject: 'Sua preparação continua. Vamos retomar de onde você parou?',
          preheader: 'Seu progresso está salvo.',
          title: 'Vamos retomar de onde você parou?',
          paragraphs: [hello, 'Pausas fazem parte de qualquer preparação. Tudo o que você já fez na Lumina continua salvo.', 'Quando quiser voltar, comece por algo pequeno: uma atividade já é um bom recomeço.'],
          cta: cta('Continuar meus estudos', '/app'),
        };
      }
      case 'product_news':
      case 'promotion':
        return this.campaign(refs.campaignId, hello);
      default:
        return this.billing(kind, user.id, refs, hello, now);
    }
  }

  private async welcome(userId: string, hello: string): Promise<EmailContent> {
    const account = await this.prisma.user.findUnique({ where: { id: userId }, select: { accountType: true } });
    const student = account?.accountType === 'STUDENT_INDEPENDENT' || account?.accountType === 'STUDENT_INSTITUTION';
    if (!student) {
      return {
        subject: 'Boas-vindas à Lumina',
        preheader: 'Sua conta está pronta.',
        title: 'Boas-vindas à Lumina',
        paragraphs: [hello, 'Sua conta está pronta. Na Lumina você acompanha turmas, atividades e a evolução dos alunos em um só lugar.'],
        cta: { label: 'Abrir a Lumina', url: this.emails.link('/app') },
      };
    }
    return {
      subject: 'Sua preparação começa entendendo onde você está.',
      preheader: 'Você não precisa estudar no escuro.',
      title: 'Você não precisa estudar no escuro',
      paragraphs: [
        hello,
        'Boas-vindas à Lumina! Aqui você organiza os estudos, pratica com questões e simulados, treina redação e acompanha a sua evolução.',
        'Para começar, monte o seu cronograma e faça o diagnóstico: poucas questões por área mostram por onde começar.',
      ],
      cta: { label: 'Montar cronograma e fazer o diagnóstico', url: this.emails.link('/app/cronograma') },
    };
  }

  // ------------------------------------------------------------- estudos

  /** Última atividade registrada; null para quem nunca estudou na plataforma. */
  async lastActivity(user: Pick<EmailRecipient, 'id' | 'lastLogin'>): Promise<Date | null> {
    const where = { userId: user.id };
    const [log, attempt, submission, review, session] = await Promise.all([
      this.prisma.studyTimeLog.aggregate({ where, _max: { startTime: true } }),
      this.prisma.questionAttempt.aggregate({ where, _max: { createdAt: true } }),
      this.prisma.simulationSubmission.aggregate({ where, _max: { submittedAt: true } }),
      this.prisma.flashcardReview.aggregate({ where, _max: { reviewedAt: true } }),
      this.prisma.authSession.aggregate({ where, _max: { lastUsedAt: true } }),
    ]);
    const studied = [log._max.startTime, attempt._max.createdAt, submission._max.submittedAt, review._max.reviewedAt].filter((d): d is Date => !!d);
    if (!studied.length) return null;
    // Entrar no app também conta como presença.
    const seen = [...studied, session._max.lastUsedAt, user.lastLogin].filter((d): d is Date => !!d);
    return new Date(Math.max(...seen.map((d) => d.getTime())));
  }

  private async reviewReminder(userId: string, hello: string, now: Date): Promise<EmailContent | null> {
    const due = { userId, nextReviewAt: { lte: brtDayEnd(now) } };
    const [topicCount, cardCount, topics] = await Promise.all([
      this.prisma.topicMastery.count({ where: due }),
      this.prisma.flashcard.count({ where: due }),
      this.prisma.topicMastery.findMany({ where: due, orderBy: { nextReviewAt: 'asc' }, take: 3, select: { topic: { select: { name: true } }, subject: { select: { name: true } } } }),
    ]);
    if (topicCount + cardCount === 0) return null;
    const pending = [
      topicCount ? plural(topicCount, 'assunto', 'assuntos') : '',
      cardCount ? plural(cardCount, 'flashcard', 'flashcards') : '',
    ].filter(Boolean).join(' e ');
    return {
      subject: 'Você tem conteúdos para revisar',
      preheader: `Para revisar: ${pending}.`,
      title: 'Hora de revisar',
      paragraphs: [hello, `Para revisar: ${pending}. Voltar ao conteúdo de tempos em tempos ajuda a lembrar dele.`],
      ...(topics.length ? { list: { title: 'Comece por aqui', items: topics.map((t) => `${t.topic.name} (${t.subject.name})`) } } : {}),
      cta: { label: 'Ir para as revisões', url: this.emails.link('/app/revisao-espacada') },
    };
  }

  private async weeklySummary(userId: string, hello: string, refs: EmailRefs, now: Date): Promise<EmailContent | null> {
    const from = new Date(refs.weekStart);
    if (Number.isNaN(from.getTime())) return null;
    const to = new Date(from.getTime() + 7 * DAY_MS);
    const range = { gte: from, lt: to };
    const today = new Date(brtDayStart(now).toISOString().slice(0, 10));
    const due = { userId, nextReviewAt: { lte: brtDayEnd(now) } };
    const nextTasks = {
      status: { in: ['PENDING' as const, 'IN_PROGRESS' as const] },
      schedule: { userId, status: 'ACTIVE' as const },
      session: { date: { gte: today, lt: new Date(today.getTime() + 7 * DAY_MS) } },
    };

    const [time, attempts, previous, simulations, flashcards, topicsDue, cardsDue, tasks] = await Promise.all([
      this.prisma.studyTimeLog.aggregate({ where: { userId, startTime: range }, _sum: { durationMinutes: true } }),
      this.prisma.questionAttempt.findMany({ where: { userId, createdAt: range }, select: { isCorrect: true, question: { select: { subject: true } } } }),
      this.prisma.questionAttempt.groupBy({ by: ['isCorrect'], where: { userId, createdAt: { gte: new Date(from.getTime() - 7 * DAY_MS), lt: from } }, _count: { _all: true } }),
      this.prisma.simulationSubmission.count({ where: { userId, submittedAt: range } }),
      this.prisma.flashcardReview.count({ where: { userId, reviewedAt: range } }),
      this.prisma.topicMastery.count({ where: due }),
      this.prisma.flashcard.count({ where: due }),
      this.prisma.studyTask.findMany({ where: nextTasks, orderBy: { session: { date: 'asc' } }, take: 3, select: { title: true } }),
    ]);

    const bySubject = new Map<string, number>();
    for (const { question } of attempts) bySubject.set(question.subject, (bySubject.get(question.subject) ?? 0) + 1);
    const count = (correct: boolean) => previous.find((row) => row.isCorrect === correct)?._count._all ?? 0;
    const numbers: WeeklyNumbers = {
      minutes: time._sum.durationMinutes ?? 0,
      answered: attempts.length,
      correct: attempts.filter((a) => a.isCorrect).length,
      previousAnswered: count(true) + count(false),
      previousCorrect: count(true),
      simulations,
      flashcards,
      pendingReviews: topicsDue + cardsDue,
      subjects: [...bySubject].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name),
    };
    if (!hasEnoughForSummary(numbers)) return null;

    const period = `${date(from)} a ${date(new Date(to.getTime() - 1))}`;
    return {
      subject: 'Sua semana de estudos na Lumina',
      preheader: `Resumo de ${period}.`,
      title: 'Sua semana de estudos',
      paragraphs: [hello, `Este é o resumo do que você registrou na Lumina de ${period}.`],
      facts: weeklyFacts(numbers),
      ...(tasks.length ? { list: { title: 'Próximas atividades do seu plano', items: tasks.map((t) => t.title) } } : {}),
      cta: { label: 'Continuar estudando', url: this.emails.link('/app') },
    };
  }

  private async campaign(id: string | undefined, hello: string): Promise<EmailContent | null> {
    const campaign = id ? await this.prisma.emailCampaign.findUnique({ where: { id } }) : null;
    if (!campaign) return null;
    return {
      subject: campaign.subject,
      preheader: campaign.title,
      title: campaign.title,
      paragraphs: [hello, ...campaign.body.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean)],
      ...(campaign.ctaPath ? { cta: { label: campaign.ctaLabel || 'Abrir a Lumina', url: this.emails.link(campaign.ctaPath) } } : {}),
    };
  }

  // --------------------------------------------------------- assinaturas

  private async billing(kind: EmailKind, userId: string, refs: EmailRefs, hello: string, now: Date): Promise<EmailContent | null> {
    const sub = refs.subscriptionId
      ? await this.prisma.subscription.findFirst({ where: { id: refs.subscriptionId, userId } })
      : null;
    if (!sub) return null;

    const cta = { label: 'Ver meu plano', url: this.emails.link('/app/plano') };
    const facts = this.planFacts(sub);
    const hasAccess = !!sub.currentPeriodEnd && sub.currentPeriodEnd > now;

    switch (kind) {
      case 'subscription_started':
        if (sub.status !== SubscriptionStatus.PENDING) return null;
        return {
          subject: 'Recebemos o seu pedido de assinatura', preheader: 'Falta a confirmação do pagamento.', title: 'Pedido de assinatura recebido',
          paragraphs: [hello, 'Seu pedido do Lumina Premium foi registrado. O acesso é liberado quando o pagamento for confirmado.'],
          facts, cta,
        };
      case 'payment_confirmed':
      case 'subscription_renewed': {
        if (!hasAccess) return null;
        const renewed = kind === 'subscription_renewed';
        const paidCount = cardDetails(sub).paidCount ?? 0;
        if (renewed && isYearlyCommitment(sub) && paidCount % YEARLY_CHARGES !== 1) {
          return {
            subject: 'Cobrança do mês confirmada', preheader: 'Obrigado por estudar com a Lumina.', title: 'Cobrança do mês confirmada',
            paragraphs: [hello, 'A cobrança deste mês do seu plano anual foi confirmada.'],
            facts, cta, note: 'Este e-mail não substitui a nota fiscal nem o comprovante de pagamento.',
          };
        }
        return {
          subject: renewed ? 'Sua assinatura foi renovada' : 'Pagamento confirmado', preheader: 'Obrigado por estudar com a Lumina.',
          title: renewed ? 'Assinatura renovada' : 'Pagamento confirmado',
          paragraphs: [hello, renewed ? 'O pagamento foi confirmado e a sua assinatura foi renovada.' : 'O seu pagamento foi confirmado e o acesso ao Lumina Premium está liberado.'],
          facts, cta, note: 'Este e-mail não substitui a nota fiscal nem o comprovante de pagamento.',
        };
      }
      case 'payment_refused': {
        // Uma nova tentativa pode ter dado certo antes deste envio.
        const paid = refs.paymentId ? await this.prisma.emailMessage.count({ where: { dedupeKey: `payment:${refs.paymentId}` } }) : 0;
        if (paid || sub.status === SubscriptionStatus.CANCELED) return null;
        return {
          subject: 'Não foi possível concluir o pagamento', preheader: 'O pagamento não foi aprovado.', title: 'Pagamento não aprovado',
          paragraphs: [hello, 'O pagamento da sua assinatura não foi aprovado. Você pode conferir os dados e tentar de novo na página do seu plano.'],
          facts, cta,
        };
      }
      case 'payment_failed':
        if (sub.status !== SubscriptionStatus.PAST_DUE) return null;
        return {
          subject: 'Há uma cobrança em aberto na sua assinatura', preheader: 'Veja como regularizar.', title: 'Cobrança em aberto',
          paragraphs: [
            hello, 'Ainda não identificamos o pagamento de uma cobrança da sua assinatura. Se você já pagou, a confirmação pode levar alguns dias.',
            ...(hasAccess ? [`Seu acesso ao Premium continua até ${date(sub.currentPeriodEnd as Date)}.`] : []),
          ],
          cta,
        };
      case 'payment_refunded':
        return {
          subject: 'Seu reembolso foi registrado', preheader: 'O estorno foi registrado.', title: 'Reembolso registrado',
          paragraphs: [hello, 'O reembolso da sua assinatura foi registrado. O prazo para o valor aparecer depende da forma de pagamento e do seu banco.', 'Sua conta e o seu histórico de estudos continuam salvos.'],
          cta,
        };
      case 'subscription_cancelled':
        if (sub.status !== SubscriptionStatus.CANCELED) return null;
        return {
          subject: 'Sua assinatura foi cancelada', preheader: 'O cancelamento foi registrado.', title: 'Assinatura cancelada',
          paragraphs: [
            hello, 'O cancelamento da sua assinatura foi registrado.',
            hasAccess ? `O que já foi pago continua valendo até ${date(sub.currentPeriodEnd as Date)}.` : 'Sua conta e o seu histórico de estudos continuam salvos no plano Gratuito.',
          ],
          cta,
        };
      case 'access_granted':
        if (sub.status !== SubscriptionStatus.ACTIVE || (sub.currentPeriodEnd && !hasAccess)) return null;
        return {
          subject: 'Seu acesso ao Lumina Premium foi liberado', preheader: 'O Premium já está ativo na sua conta.', title: 'Acesso Premium liberado',
          paragraphs: [hello, 'A equipe da Lumina liberou o Premium na sua conta, sem cobrança.'],
          facts, cta,
        };
      case 'annual_renewal_notice': {
        const { nextChargeAt, endAfter } = cardDetails(sub);
        if (sub.status === SubscriptionStatus.CANCELED || endAfter) return null;
        const charge = chargeCentsOf(sub);
        return {
          subject: 'Seu plano anual vai renovar', preheader: 'Veja a data e como desligar a renovação.', title: 'Seu plano anual vai renovar',
          paragraphs: [
            hello, 'As 12 cobranças do seu plano anual foram feitas. Obrigado por estudar com a Lumina.',
            `Ele renova por mais 12 meses${nextChargeAt ? ` em ${date(new Date(nextChargeAt))}` : ' na próxima cobrança'}, com 12 cobranças mensais${charge ? ` de ${money(charge)}` : ''}.`,
            'Se não quiser renovar, desligue a renovação em "Meu plano" antes dessa data.',
          ],
          cta,
        };
      }
      case 'annual_renewal_off': {
        const { paidCount = 0, endAfter } = cardDetails(sub);
        if (!endAfter) return null;
        const left = Math.max(0, endAfter - paidCount);
        return {
          subject: 'A renovação do seu plano anual foi desligada', preheader: 'O plano não renova no ano que vem.', title: 'Renovação desligada',
          paragraphs: [
            hello, 'O seu plano anual não vai renovar.',
            left ? `Ainda ${left === 1 ? 'falta 1 cobrança' : `faltam ${left} cobranças`} deste ano, como combinado na contratação. O Premium continua enquanto elas forem pagas.` : 'Todas as cobranças deste ano já foram feitas e não haverá outras.',
          ],
          cta,
        };
      }
      case 'subscription_expiring':
        if (!hasAccess || this.isRecurring(sub) || (await this.hasLaterAccess(userId, sub, now))) return null;
        return {
          subject: `Seu Premium vai até ${date(sub.currentPeriodEnd as Date)}`, preheader: 'O acesso não é renovado automaticamente.', title: 'Seu Premium está perto do fim',
          paragraphs: [hello, `Seu acesso ao Lumina Premium vai até ${date(sub.currentPeriodEnd as Date)} e não é renovado automaticamente.`, 'Depois dessa data, sua conta continua no plano Gratuito, com o seu histórico salvo.'],
          cta,
        };
      case 'subscription_expired': {
        if (hasAccess || !sub.currentPeriodEnd) return null;
        const refunded = await this.prisma.emailMessage.count({ where: { dedupeKey: `refund:${sub.id}` } });
        const cutShort = sub.canceledAt && Math.abs(sub.canceledAt.getTime() - sub.currentPeriodEnd.getTime()) < 60_000;
        if (refunded || cutShort || (await this.entitlements.resolve(userId, now)).tier !== PlanTier.FREE) return null;
        return {
          subject: 'Seu acesso ao Premium terminou', preheader: 'Sua conta continua no plano Gratuito.', title: 'Seu acesso ao Premium terminou',
          paragraphs: [hello, 'Seu período no Lumina Premium terminou. Sua conta continua ativa no plano Gratuito, com todo o seu histórico salvo.'],
          cta,
        };
      }
      default:
        return null;
    }
  }

  /** Assinatura com cobrança automática: não "está acabando". */
  private isRecurring(sub: Subscription): boolean {
    const renews = (sub.source === SubscriptionSource.ASAAS && sub.billingCycle === BillingCycle.MONTHLY) || (sub.source === SubscriptionSource.MERCADO_PAGO && !!sub.providerSubscriptionId);
    return renews && sub.status !== SubscriptionStatus.CANCELED;
  }

  private async hasLaterAccess(userId: string, sub: Subscription, now: Date): Promise<boolean> {
    const { tier, accessUntil } = await this.entitlements.resolve(userId, now);
    if (tier === PlanTier.FREE) return false;
    return !accessUntil || accessUntil > (sub.currentPeriodEnd as Date);
  }

  private planFacts(sub: Subscription) {
    const paid = sub.source === SubscriptionSource.ASAAS || sub.source === SubscriptionSource.MERCADO_PAGO;
    return [
      { label: 'Plano', value: paid ? `Premium ${sub.billingCycle === BillingCycle.YEARLY ? 'anual' : 'mensal'}` : 'Premium' },
      ...(paid && sub.priceCents ? [{ label: 'Valor do plano', value: isYearlyCommitment(sub) ? `${YEARLY_CHARGES} cobranças de ${money(chargeCentsOf(sub) as number)}` : money(sub.priceCents) }] : []),
      ...(sub.currentPeriodEnd && sub.status !== SubscriptionStatus.PENDING ? [{ label: 'Acesso até', value: date(sub.currentPeriodEnd) }] : []),
    ];
  }
}

