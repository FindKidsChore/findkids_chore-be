import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { EmailService } from './email.service';
import { PushService } from './push.service';
import { NotificationProcessor } from './notification.processor';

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
    NotificationProcessor, // Worker xử lý Queue
  ],
  exports: [EmailService, PushService],
})
export class NotificationsModule {}
