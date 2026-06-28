import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { NotificationService } from './notification.service';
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
    NotificationService,
    EmailService,
    PushService,
    NotificationProcessor, // Worker xử lý Queue
  ],
  exports: [NotificationService, EmailService, PushService], // Export để các module khác xài
})
export class NotificationsModule {}
