import { Module } from '@nestjs/common';
import { AiModule } from '../../ai/ai.module';
import { QuestionsModule } from '../questions.module';
import { CaptureController, ModerationController, PrivateQuestionsController, SolutionsController } from './capture.controller';
import { CaptureService } from './capture.service';
import { SolutionsService } from './solutions.service';

/** Captura Inteligente de Questões e resoluções colaborativas (docs/CAPTURA_INTELIGENTE.md). */
@Module({
  imports: [QuestionsModule, AiModule],
  controllers: [CaptureController, PrivateQuestionsController, SolutionsController, ModerationController],
  providers: [CaptureService, SolutionsService],
  exports: [CaptureService],
})
export class CaptureModule {}
