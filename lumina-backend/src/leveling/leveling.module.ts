import { Module } from '@nestjs/common';
import { QuestionsModule } from '../questions/questions.module';
import { LevelingController } from './leveling.controller';
import { LevelingService } from './leveling.service';

@Module({
  imports: [QuestionsModule],
  controllers: [LevelingController],
  providers: [LevelingService],
})
export class LevelingModule {}
