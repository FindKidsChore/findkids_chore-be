import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { EmailService } from './email.service';
import { PushService } from './push.service';
import { NotificationProcessor } from './notification.processor';
import { ChoreOverdueProcessor } from './chore-overdue.processor';

@Module({
  imports: [
    // Đăng ký queue có tên 'notifications'
    BullModule.registerQueue({
      name: 'notifications',
    }),
  ],
  providers: [
    EmailService,
    PushService,
    ChoreOverdueProcessor,
    NotificationProcessor, // Worker xử lý Queue
  ],
  exports: [EmailService, PushService],
})
export class NotificationsModule {}
