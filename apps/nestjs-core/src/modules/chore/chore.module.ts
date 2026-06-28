import { Module } from '@nestjs/common';
import { ChoreService } from './chore.service';
import { ChoreController } from './chore.controller';

@Module({
  imports: [],
  providers: [ChoreService],
  controllers: [ChoreController],
})
export class ChoreModule {}
