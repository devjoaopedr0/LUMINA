import { Module } from '@nestjs/common';
import { AiModule } from '../../ai/ai.module';
import { QuestionsModule } from '../questions.module';
import { ExamImportController, QuestionGenerationController } from './exam-import.controller';
import { ExamImportService } from './exam-import.service';
import { QuestionGenerationService } from './question-generation.service';

/** Importação de provas em PDF e questões geradas pela LuminIA (docs/IMPORTACAO_PROVAS.md). */
@Module({
  imports: [QuestionsModule, AiModule],
  controllers: [ExamImportController, QuestionGenerationController],
  providers: [ExamImportService, QuestionGenerationService],
})
export class ExamImportModule {}
