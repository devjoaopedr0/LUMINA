import { Module } from '@nestjs/common';
import { QuestionsModule } from '../questions/questions.module';
import { WhiteboardsController } from './whiteboards.controller';
import { WhiteboardsService } from './whiteboards.service';

/** Quadro branco do aluno (questões e videoaulas). */
@Module({
  imports: [QuestionsModule],
  controllers: [WhiteboardsController],
  providers: [WhiteboardsService],
})
export class WhiteboardsModule {}
