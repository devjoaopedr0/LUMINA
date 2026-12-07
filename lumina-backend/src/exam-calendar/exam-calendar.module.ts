import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, UnprocessableEntityException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { AccountType, StudentExam } from '@prisma/client';
import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../database/prisma.service';
import { dayKey } from '../groups/group-rules';
import { UserWithProfile } from '../users/users.repository';
import { addDays, catalogExam, daysBetween, upcomingCatalog, type CatalogExam, type EveFocus, type ExamDateStatus } from './exam-catalog';

const STUDENT_TYPES: AccountType[] = [AccountType.STUDENT_INDEPENDENT, AccountType.STUDENT_INSTITUTION];

export const EXAM_CALENDAR_RULES = {
  /** Provas futuras marcadas ao mesmo tempo. */
  maxUpcoming: 20,
  /** Prova própria: até 3 anos à frente. */
  maxAheadDays: 3 * 366,
  /** Provas que já passaram continuam na lista por alguns dias. */
  keepPastDays: 7,
};

export class AddStudentExamDto {
  @ApiPropertyOptional({ example: 'enem-1:2027', description: 'Prova do catálogo. Sem ela, informe title e date.' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  catalogKey?: string;

  @ApiPropertyOptional({ example: 'Simulado do colégio' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title?: string;

  @ApiPropertyOptional({ example: '2027-03-14' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;
}

export interface StudentExamView {
  id: string;
  title: string;
  description: string | null;
  date: string;
  endDate: string | null;
  /** Prova própria: a data é a que o aluno informou. */
  status: ExamDateStatus | 'PROPRIA';
  source: string | null;
  catalogKey: string | null;
  focus: EveFocus;
  daysLeft: number;
  /** A data do catálogo mudou desde que o aluno marcou (ex.: a banca confirmou outra). */
  dateChanged: boolean;
}

export function validCalendarDay(day: string): boolean {
  const d = new Date(`${day}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

export function examView(exam: Pick<StudentExam, 'id' | 'title' | 'date' | 'catalogKey'>, today: string, lookup: (key: string) => CatalogExam | null = catalogExam): StudentExamView {
  const live = exam.catalogKey ? lookup(exam.catalogKey) : null;
  const date = live?.date ?? exam.date;
  return {
    id: exam.id,
    title: live?.title ?? exam.title,
    description: live?.description ?? null,
    date,
    endDate: live?.endDate ?? null,
    status: live?.status ?? 'PROPRIA',
    source: live?.source ?? null,
    catalogKey: exam.catalogKey,
    focus: live?.focus ?? 'OUTRA',
    daysLeft: daysBetween(today, date),
    dateChanged: !!live && live.date !== exam.date,
  };
}

/** Já terminou há mais de alguns dias: sai da lista. */
function isOld(view: StudentExamView, today: string): boolean {
  return (view.endDate ?? view.date) < addDays(today, -EXAM_CALENDAR_RULES.keepPastDays);
}

@Injectable()
export class ExamCalendarService {
  constructor(private readonly prisma: PrismaService) {}

  private assertStudent(user: UserWithProfile) {
    if (!STUDENT_TYPES.includes(user.accountType)) throw new ForbiddenException('O calendário de provas é para alunos.');
  }

  catalog(user: UserWithProfile, now = new Date()): CatalogExam[] {
    this.assertStudent(user);
    return upcomingCatalog(dayKey(now));
  }

  async mine(user: UserWithProfile, now = new Date()): Promise<StudentExamView[]> {
    this.assertStudent(user);
    const today = dayKey(now);
    const exams = await this.prisma.studentExam.findMany({ where: { userId: user.id }, orderBy: { date: 'asc' } });
    return exams
      .map((exam) => examView(exam, today))
      .filter((view) => !isOld(view, today))
      .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  }

  async add(user: UserWithProfile, dto: AddStudentExamDto, now = new Date()): Promise<StudentExamView> {
    this.assertStudent(user);
    const today = dayKey(now);
    let data: { title: string; date: string; catalogKey: string | null };
    if (dto.catalogKey) {
      const entry = catalogExam(dto.catalogKey);
      if (!entry) throw new UnprocessableEntityException('Prova não encontrada no catálogo.');
      if ((entry.endDate ?? entry.date) < today) throw new UnprocessableEntityException('Essa prova já aconteceu.');
      const existing = await this.prisma.studentExam.findFirst({ where: { userId: user.id, catalogKey: entry.key } });
      if (existing) return examView(existing, today);
      data = { title: entry.title, date: entry.date, catalogKey: entry.key };
    } else {
      const title = dto.title?.trim();
      if (!title || title.length < 2) throw new UnprocessableEntityException('Dê um nome para a prova.');
      if (!dto.date || !validCalendarDay(dto.date)) throw new UnprocessableEntityException('Informe a data da prova.');
      if (dto.date < today) throw new UnprocessableEntityException('A data da prova já passou.');
      if (dto.date > addDays(today, EXAM_CALENDAR_RULES.maxAheadDays)) throw new UnprocessableEntityException('A prova pode ser marcada até 3 anos à frente.');
      data = { title, date: dto.date, catalogKey: null };
    }
    const upcoming = await this.prisma.studentExam.count({ where: { userId: user.id, date: { gte: today } } });
    if (upcoming >= EXAM_CALENDAR_RULES.maxUpcoming) throw new UnprocessableEntityException(`Você pode marcar até ${EXAM_CALENDAR_RULES.maxUpcoming} provas. Tire uma para marcar outra.`);
    const exam = await this.prisma.studentExam.create({ data: { userId: user.id, ...data } });
    return examView(exam, today);
  }

  async remove(user: UserWithProfile, id: string): Promise<void> {
    this.assertStudent(user);
    const { count } = await this.prisma.studentExam.deleteMany({ where: { id, userId: user.id } });
    if (!count) throw new NotFoundException('Prova não encontrada.');
  }
}

@ApiTags('exam-calendar')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('exam-calendar')
export class ExamCalendarController {
  constructor(private readonly service: ExamCalendarService) {}

  @Get('catalog')
  @ApiOperation({ summary: 'Provas e vestibulares dos próximos meses: data confirmada pela banca ou prevista pelo padrão dos anos anteriores.' })
  catalog(@CurrentUser() user: UserWithProfile) {
    return this.service.catalog(user);
  }

  @Get('mine')
  @ApiOperation({ summary: 'Provas marcadas pelo aluno, com a data atual do catálogo e os dias que faltam.' })
  mine(@CurrentUser() user: UserWithProfile) {
    return this.service.mine(user);
  }

  @Post('mine')
  @ApiOperation({ summary: 'Marca uma prova do catálogo (catalogKey) ou uma prova própria (title e date).' })
  add(@CurrentUser() user: UserWithProfile, @Body() dto: AddStudentExamDto) {
    return this.service.add(user, dto);
  }

  @Delete('mine/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Tira uma prova do calendário.' })
  remove(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(user, id);
  }
}

@Module({
  controllers: [ExamCalendarController],
  providers: [ExamCalendarService],
})
export class ExamCalendarModule {}
