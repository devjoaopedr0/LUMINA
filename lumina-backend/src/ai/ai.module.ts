import { Module } from '@nestjs/common';
import { QuestionsModule } from '../questions/questions.module';
import { SchedulesModule } from '../schedules/schedules.module';
import { StudentContextService } from './student-context';
import { AiService } from './ai.service';
import { AiUsageReportService } from './ai-usage-report.service';
import { AiController } from './ai.controller';
import { TopicLessonsService } from './topic-lessons.service';
import { AdaptQuestionController } from './adapt-question.controller';
import { AdaptQuestionService } from './adapt-question.service';
import { SimilarQuestionController } from './similar-question.controller';
import { SimilarQuestionService } from './similar-question.service';
import { VideoLessonsService } from './video-lessons.service';

@Module({
  imports: [SchedulesModule, QuestionsModule],
  controllers: [AiController, SimilarQuestionController, AdaptQuestionController],
  providers: [AiService, AiUsageReportService, TopicLessonsService, SimilarQuestionService, AdaptQuestionService, VideoLessonsService, StudentContextService],
  exports: [AiService],
})
export class AiModule {}
