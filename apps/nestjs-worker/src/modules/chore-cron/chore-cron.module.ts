import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ChoreCronService } from './chore-cron.service';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'notifications',
    }),
  ],
  providers: [ChoreCronService],
})
export class ChoreCronModule {}
