import { Module } from '@nestjs/common';
import { ChoreCronService } from './chore-cron.service';

@Module({
  providers: [ChoreCronService],
})
export class ChoreCronModule {}
