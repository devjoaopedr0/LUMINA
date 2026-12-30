import { join } from 'node:path';
import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { ClassSerializerInterceptor } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { DatabaseModule } from './database/prisma.module';
import { QuestionsModule } from './questions/questions.module';
import { SchedulesModule } from './schedules/schedules.module';
import { MentalMathModule } from './mental-math/mental-math.module';
import { EssaysModule } from './essays/essays.module';
import { EssayCorrectionModule } from './essay-correction/essay-correction.module';
import { EssayReviewModule } from './essay-review/essay-review.module';
import { SimulationsModule } from './simulations/simulations.module';
import { UsersModule } from './users/users.module';
import { WorkspacesModule } from './workspaces/workspaces.module';
import { InstitutionsModule } from './institutions/institutions.module';
import { validateEnv } from './config/env.validation';
import { RateLimitMiddleware } from './common/middleware/rate-limit.middleware';
import { AiModule } from './ai/ai.module';
import { CutoffsModule } from './cutoffs/cutoffs.module';
import { NotebooksModule } from './notebooks/notebooks.module';
import { AnswerKeysModule } from './answer-keys/answer-keys.module';
import { InstitutionalAnalyticsModule } from './institutional-analytics/institutional-analytics.module';
import { LevelingModule } from './leveling/leveling.module';
import { WhiteboardsModule } from './whiteboards/whiteboards.module';
import { GoalsModule } from './goals/goals.module';
import { ExamCalendarModule } from './exam-calendar/exam-calendar.module';
import { GamificationModule } from './gamification/gamification.module';
import { MaterialsModule } from './materials/materials.module';
import { ReportsModule } from './reports/reports.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ClassRoomsModule } from './class-rooms/class-rooms.module';
import { PlansModule } from './plans/plans.module';
import { GroupsModule } from './groups/groups.module';
import { FlashcardsModule } from './flashcards/flashcards.module';
import { HealthModule } from './health/health.module';
import { InterestModule } from './interest/interest.module';
import { JobsModule } from './jobs/jobs.module';
import { TrialsModule } from './trials/trials.module';
import { SignupModule } from './signup/signup.module';
import { BetaModule } from './beta/beta.module';
import { UploadsModule } from './uploads/uploads.module';
import { PrivacyModule } from './privacy/privacy.module';
import { StorageModule } from './storage/storage.module';
import { CaptureModule } from './questions/capture/capture.module';
import { ExamImportModule } from './questions/exam-import/exam-import.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      // Ancorado em __dirname (não em process.cwd()) — o default do
      // ConfigModule resolve `.env` relativo ao cwd do processo que
      // invocou o Node, que varia conforme a ferramenta usada pra rodar
      // (ex: `npm run --prefix`), e silenciosamente falha ao achar o
      // arquivo se o cwd não for a raiz do projeto.
      envFilePath: join(__dirname, '..', '.env'),
    }),
    DatabaseModule,
    StorageModule,
    PlansModule,
    GroupsModule,
    UsersModule,
    AuthModule,
    WorkspacesModule,
    InstitutionsModule,
    QuestionsModule,
    CaptureModule,
    ExamImportModule,
    SchedulesModule,
    MentalMathModule,
    EssaysModule,
    EssayCorrectionModule,
    EssayReviewModule,
    SimulationsModule,
    AiModule,
    CutoffsModule,
    NotebooksModule,
    AnswerKeysModule,
    InstitutionalAnalyticsModule,
    LevelingModule,
    WhiteboardsModule,
    GoalsModule,
    ExamCalendarModule,
    GamificationModule,
    MaterialsModule,
    FlashcardsModule,
    ReportsModule,
    NotificationsModule,
    ClassRoomsModule,
    HealthModule,
    PrivacyModule,
    UploadsModule,
    JobsModule,
    InterestModule,
    TrialsModule,
    SignupModule,
    BetaModule,
  ],
  providers: [
    RateLimitMiddleware,
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    // Defesa extra: garante que @Exclude/@Expose (ver UserResponseDto) seja
    // respeitado mesmo se algum handler futuro devolver uma instância sem
    // passar pelo mapeamento manual do UsersService.
    { provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RateLimitMiddleware).forRoutes({ path: '*path', method: RequestMethod.ALL });
  }
}
