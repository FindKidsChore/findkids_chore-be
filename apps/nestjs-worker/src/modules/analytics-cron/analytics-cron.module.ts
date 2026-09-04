import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { AnalyticsCronService } from './analytics-cron.service';
import { AnalyticsProcessor } from './analytics.processor';

import { AiModule } from '../ai/ai.module';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'analytics',
    }),
    AiModule,
  ],
  providers: [AnalyticsCronService, AnalyticsProcessor],
})
export class AnalyticsCronModule {}
