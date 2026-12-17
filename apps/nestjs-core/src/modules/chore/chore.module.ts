import { Module } from '@nestjs/common';
import { ChoreService } from './chore.service';
import { ChoreController } from './chore.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { ChoreOverdueNoticesService } from './chore-overdue-notices.service';

@Module({
  imports: [NotificationsModule],
  providers: [ChoreService, ChoreOverdueNoticesService],
  controllers: [ChoreController],
})
export class ChoreModule {}
