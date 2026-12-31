import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { AccountType, Prisma, SubscriptionSource, SubscriptionStatus, UserStatus, WorkspaceType } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { SharedLimitsService } from '../common/shared-limits.service';
import { PrismaService } from '../database/prisma.service';
import { StorageService } from '../storage/storage.service';
import { DELETE_CONFIRMATION, USER_LINKS, delegateName } from './account-data';

const STUDENTS: AccountType[] = [AccountType.STUDENT_INDEPENDENT, AccountType.STUDENT_INSTITUTION];
const ATTEMPTS_PER_HOUR = 5;

type Tx = Prisma.TransactionClient;
type Delegate = { deleteMany: (args: object) => Promise<{ count: number }> };

/** E-mail que nunca recebe nada e libera o endereço original para um cadastro novo. */
export const removedEmail = (userId: string) => `removido-${userId}@conta-excluida.invalid`;

/**
 * Exclusão pelo próprio aluno (LGPD, art. 18, VI). A conta fica anônima:
 * some o que é pessoal, e as respostas nas turmas continuam nos relatórios
 * do professor como "Aluno removido". As regras de cada tabela estão em
 * account-data.ts. Não pode ser desfeita.
 */
@Injectable()
export class AccountDeletionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: SharedLimitsService,
    // Fotos das capturas e imagens das resoluções ficam fora do banco.
    @Optional() private readonly storage?: StorageService,
  ) {}

  async delete(userId: string, input: { confirmation: string; password?: string }, now = new Date()): Promise<void> {
    if (!(await this.limits.allow('account-delete', userId, ATTEMPTS_PER_HOUR, 60 * 60_000))) {
      throw new HttpException('Muitas tentativas. Aguarde uma hora e tente de novo.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, status: true, accountType: true, passwordHash: true, deletedAt: true } });
    if (!user || user.deletedAt || user.status !== UserStatus.ACTIVE) throw new NotFoundException('Conta não encontrada.');
    if (!STUDENTS.includes(user.accountType)) {
      throw new ForbiddenException('Contas de professor, coordenação, direção e administração são encerradas pelo atendimento, porque têm turmas e conteúdos de outras pessoas.');
    }
    if (input.confirmation.trim().toUpperCase() !== DELETE_CONFIRMATION) {
      throw new BadRequestException(`Digite ${DELETE_CONFIRMATION} para confirmar.`);
    }
    if (user.passwordHash && !(await bcrypt.compare(input.password ?? '', user.passwordHash))) {
      throw new BadRequestException('Senha incorreta.');
    }
    await this.assertNothingPending(userId);

    // Arquivos que somem junto com as linhas apagadas (capturas e resoluções).
    const files = await this.storedFiles(userId);
    await this.prisma.$transaction((tx) => this.run(tx, userId, now), { timeout: 60_000, maxWait: 10_000 });
    await this.storage?.remove(files);
  }

  private async storedFiles(userId: string): Promise<string[]> {
    if (!this.storage) return [];
    const [captures, solutions] = await Promise.all([
      this.prisma.questionScanImage.findMany({ where: { upload: { userId } }, select: { storageKey: true } }),
      this.prisma.questionSolutionImage.findMany({ where: { solution: { userId } }, select: { storageKey: true } }),
    ]);
    // A foto que virou imagem de uma questão mantida (acervo) continua.
    const kept = new Set(
      (await this.prisma.questionAsset.findMany({ where: { storageKey: { in: captures.map((c) => c.storageKey) } }, select: { storageKey: true } })).map((a) => a.storageKey),
    );
    return [...captures.map((c) => c.storageKey).filter((k) => !kept.has(k)), ...solutions.map((s) => s.storageKey)];
  }

  /** O que impede a exclusão agora (e o que a pessoa precisa fazer antes). */
  private async assertNothingPending(userId: string) {
    const paid = await this.prisma.subscription.count({
      where: {
        userId,
        OR: [
          { source: SubscriptionSource.ASAAS, status: { in: [SubscriptionStatus.PENDING, SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE] } },
          // A assinatura mensal continua cobrando; fora dela, só um link ainda aberto.
          { source: SubscriptionSource.MERCADO_PAGO, providerSubscriptionId: { not: null }, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE] } },
          { source: SubscriptionSource.MERCADO_PAGO, status: SubscriptionStatus.PENDING },
        ],
      },
    });
    const yearly = paid && await this.prisma.subscription.count({
      where: { userId, source: SubscriptionSource.MERCADO_PAGO, billingType: 'CARD', billingCycle: 'YEARLY', providerPaymentId: { not: null }, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE] } },
    });
    // Cancelar o anual não encerra as 12 cobranças: aqui uma pessoa precisa resolver.
    if (yearly) throw new ConflictException('O seu plano anual ainda tem cobranças em andamento. Escreva para o apoio da Lumina para encerrar o plano e excluir a conta.');
    if (paid) throw new ConflictException('Cancele a assinatura em "Meu plano" antes de excluir a conta, para não haver novas cobranças.');

    const groups = await this.prisma.studyGroup.findMany({
      where: { ownerId: userId, members: { some: { userId: { not: userId }, status: 'ACTIVE' } } },
      select: { name: true },
    });
    if (groups.length) {
      throw new ConflictException(`Passe a posse destes grupos para outro membro antes de excluir a conta: ${groups.map((g) => g.name).join(', ')}.`);
    }
  }

  private async run(tx: Tx, userId: string, now: Date) {
    const delegate = (model: string) => (tx as unknown as Record<string, Delegate>)[delegateName(model)];
    const linked = await this.inClassOrInstitution(tx, userId);

    // Grupos em que a pessoa era a única: somem junto (salas, metas e conversa).
    await tx.studyGroup.deleteMany({ where: { ownerId: userId } });
    // Simulados pessoais (e as respostas dela neles). Os das turmas ficam.
    await tx.simulation.deleteMany({ where: { createdBy: userId, classId: null } });
    // Foto do cartão-resposta: some a imagem, ficam as respostas.
    await tx.answerSheetUpload.updateMany({ where: { studentId: userId }, data: { image: null } });

    for (const link of USER_LINKS) {
      const remove = link.onDelete === 'delete' || (link.onDelete === 'performance' && !linked);
      if (remove) await delegate(link.model).deleteMany({ where: { [link.field]: userId, ...link.where } });
    }

    await tx.userProfile.updateMany({
      where: { userId },
      data: {
        firstName: 'Aluno', lastName: 'removido', username: `removido_${userId.replace(/-/g, '').slice(0, 12)}`,
        avatarUrl: null, phone: null, birthDate: null, bio: null, schoolName: null, desiredCourse: null, targetUniversity: null,
      },
    });
    await tx.user.update({
      where: { id: userId },
      data: {
        email: removedEmail(userId),
        passwordHash: null,
        googleId: null,
        emailVerified: false,
        status: UserStatus.INACTIVE,
        deletedAt: now,
        // Tokens já emitidos deixam de valer.
        sessionVersion: { increment: 1 },
      },
    });
  }

  private async inClassOrInstitution(tx: Tx, userId: string): Promise<boolean> {
    const [classes, institutions] = await Promise.all([
      tx.classMember.count({ where: { userId } }),
      tx.workspaceMember.count({ where: { userId, workspace: { type: WorkspaceType.INSTITUTION } } }),
    ]);
    return classes + institutions > 0;
  }
}
