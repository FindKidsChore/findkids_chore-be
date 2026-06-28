import { Module } from '@nestjs/common';
import { ChoreService } from './chore.service';
import { ChoreController } from './chore.controller';
import { EventsModule } from '../events/events.module';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [EventsModule, AiModule],
  providers: [ChoreService],
  controllers: [ChoreController],
})
export class ChoreModule {}
