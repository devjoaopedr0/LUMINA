import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Injectable, Module, Post, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { AccountType, PlanTier, SubscriptionSource, SubscriptionStatus } from '@prisma/client';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AllowDuringSignup } from '../common/decorators/allow-during-signup.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../database/prisma.service';
import { CreateInstitutionDto } from '../institutions/institutions.dto';
import { InstitutionsService } from '../institutions/institutions.service';
import { EntitlementsService } from '../plans/entitlements.service';
import { UserResponseDto } from '../users/dto/user-response.dto';
import { MAX_TEACHER_SUBJECTS, TEACHER_SUBJECTS } from '../users/teacher-subjects';
import { UsersModule } from '../users/users.module';
import { UsersRepository, UserWithProfile } from '../users/users.repository';
import { UsersService } from '../users/users.service';
import { assertSignupOpen, openSignupProfiles, SIGNUP_PROFILES, type SignupProfile } from './open-profiles';
import { canSwitchProfile, nextStudentStep, STUDENT_STEPS, type SignupStep, type StudentStep } from './signup-steps';

export class AdvanceSignupDto {
  @ApiProperty({ enum: STUDENT_STEPS, description: 'Etapa que a pessoa acabou de concluir (ou pular).' })
  @IsIn(STUDENT_STEPS)
  from!: StudentStep;
}

export class SignupSubjectsDto {
  @ApiProperty({ type: [String], description: 'Matérias lecionadas; a primeira é a principal.' })
  @IsArray()
  @ArrayMinSize(1, { message: 'Escolha pelo menos uma matéria.' })
  @ArrayMaxSize(MAX_TEACHER_SUBJECTS, { message: `Escolha até ${MAX_TEACHER_SUBJECTS} matérias.` })
  @IsIn(TEACHER_SUBJECTS, { each: true, message: 'Escolha matérias da lista.' })
  subjects!: string[];
}

export class SignupProfileDto {
  @ApiProperty({ enum: SIGNUP_PROFILES })
  @IsIn(SIGNUP_PROFILES)
  profile!: SignupProfile;
}

const START_OF: Record<SignupProfile, { accountType: AccountType; signupStep: SignupStep }> = {
  STUDENT: { accountType: AccountType.STUDENT_INDEPENDENT, signupStep: 'PLAN' },
  TEACHER: { accountType: AccountType.TEACHER, signupStep: 'SUBJECTS' },
  // Só vira DIRECTOR quando a instituição existe (InstitutionsService.createInTransaction).
  INSTITUTION: { accountType: AccountType.STUDENT_INDEPENDENT, signupStep: 'INSTITUTION' },
};

/** Etapas do cadastro depois da conta criada. O servidor decide quando cada uma termina. */
@Injectable()
export class SignupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlements: EntitlementsService,
    private readonly usersRepository: UsersRepository,
    private readonly usersService: UsersService,
  ) {}

  /**
   * Conclui a etapa `from` do aluno. Repetir a chamada (dois cliques, voltar e
   * salvar de novo uma etapa já feita) não pula nem retrocede nada.
   */
  async advance(user: UserWithProfile, from: StudentStep): Promise<UserResponseDto> {
    if (user.signupStep !== from) return this.current(user.id);
    this.assertEmail(user);
    let next: SignupStep | null = nextStudentStep(from);
    if (from === 'PLAN') {
      const plan = await this.entitlements.resolve(user.id);
      if (plan.tier === PlanTier.FREE) throw new ForbiddenException('Seu pagamento ainda não foi confirmado.');
      // Aceitou um convite de escola como professor ou gestor: não tem escolhas de aluno.
      if (!plan.isStudent) next = null;
    }
    if (from === 'TRACKS' && !user.profile?.studyTracks?.length) {
      throw new BadRequestException('Escolha pelo menos um vestibular.');
    }
    await this.prisma.user.updateMany({ where: { id: user.id, signupStep: from }, data: { signupStep: next } });
    return this.current(user.id);
  }

  /** Professor: escolher as matérias conclui o cadastro. */
  async saveSubjects(user: UserWithProfile, subjects: string[]): Promise<UserResponseDto> {
    this.assertStep(user, 'SUBJECTS');
    this.assertEmail(user);
    const unique = [...new Set(subjects)];
    const data = { subject: unique[0], subjects: unique };
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.user.updateMany({ where: { id: user.id, signupStep: 'SUBJECTS' }, data: { signupStep: null } });
      if (!claimed.count) return; // outro clique já concluiu
      await tx.teacherProfile.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data });
    });
    return this.current(user.id);
  }

  /** Responsável pela instituição: criar a instituição conclui o cadastro. */
  async saveInstitution(user: UserWithProfile, dto: CreateInstitutionDto): Promise<UserResponseDto> {
    this.assertStep(user, 'INSTITUTION');
    this.assertEmail(user);
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.user.updateMany({ where: { id: user.id, signupStep: 'INSTITUTION' }, data: { signupStep: null } });
      if (claimed.count) await InstitutionsService.createInTransaction(tx, user.id, dto);
    });
    return this.current(user.id);
  }

  /** "Não sou aluno": troca o perfil antes de concluir (o Google sempre cria conta de aluno). */
  async switchProfile(user: UserWithProfile, profile: SignupProfile): Promise<UserResponseDto> {
    assertSignupOpen(profile);
    if (!canSwitchProfile(user.signupStep)) throw new ConflictException('Não dá mais para trocar o tipo de conta neste cadastro.');
    if (user.accountType === AccountType.STUDENT_INSTITUTION) throw new ConflictException('Sua conta já está vinculada a uma instituição.');
    const charge = await this.prisma.subscription.findFirst({
      where: { userId: user.id, source: SubscriptionSource.ASAAS, status: { not: SubscriptionStatus.CANCELED } },
      select: { id: true },
    });
    if (charge) throw new ConflictException('Você já tem uma cobrança em aberto. Cancele a cobrança antes de trocar o tipo de conta.');
    await this.prisma.user.updateMany({ where: { id: user.id, signupStep: user.signupStep }, data: START_OF[profile] });
    return this.current(user.id);
  }

  private assertStep(user: UserWithProfile, step: SignupStep): void {
    if (user.signupStep !== step) throw new ConflictException('Esta etapa do cadastro já foi concluída.');
  }

  private assertEmail(user: UserWithProfile): void {
    if (!user.emailVerified) throw new ForbiddenException('Confirme seu e-mail para continuar.');
  }

  private async current(userId: string): Promise<UserResponseDto> {
    const user = await this.usersRepository.findById(userId);
    if (!user) throw new UnauthorizedException();
    return this.usersService.toPublicUser(user);
  }
}

@ApiTags('signup')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@AllowDuringSignup()
@Controller('signup')
export class SignupController {
  constructor(private readonly signup: SignupService) {}

  @Post('advance')
  @HttpCode(200)
  @ApiOperation({ summary: 'Conclui uma etapa do cadastro do aluno. A do plano exige pagamento confirmado.' })
  advance(@CurrentUser() user: UserWithProfile, @Body() dto: AdvanceSignupDto) {
    return this.signup.advance(user, dto.from);
  }

  @Post('subjects')
  @HttpCode(200)
  @ApiOperation({ summary: 'Professor escolhe as matérias e conclui o cadastro.' })
  subjects(@CurrentUser() user: UserWithProfile, @Body() dto: SignupSubjectsDto) {
    return this.signup.saveSubjects(user, dto.subjects);
  }

  @Post('institution')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cria a instituição do responsável e conclui o cadastro.' })
  institution(@CurrentUser() user: UserWithProfile, @Body() dto: CreateInstitutionDto) {
    return this.signup.saveInstitution(user, dto);
  }

  @Post('profile')
  @HttpCode(200)
  @ApiOperation({ summary: 'Troca o tipo de conta antes de concluir o cadastro.' })
  profile(@CurrentUser() user: UserWithProfile, @Body() dto: SignupProfileDto) {
    return this.signup.switchProfile(user, dto.profile);
  }
}

@ApiTags('signup')
@Controller('public')
export class SignupProfilesController {
  @Get('signup-profiles')
  @ApiOperation({ summary: 'Perfis que podem se inscrever agora. Público: a tela de cadastro usa antes do login.' })
  profiles() {
    return { profiles: openSignupProfiles() };
  }
}

@Module({
  imports: [UsersModule],
  controllers: [SignupController, SignupProfilesController],
  providers: [SignupService],
})
export class SignupModule {}
