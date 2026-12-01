import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { NotificationService } from './notification.service';
import { NotificationsController } from './notifications.controller';

@Module({
  imports: [
    // Đăng ký queue có tên 'notifications'
    BullModule.registerQueue({
      name: 'notifications',
    }),
  ],
  providers: [NotificationService],
  controllers: [NotificationsController],
  exports: [NotificationService], // Export để các module khác xài
})
export class NotificationsModule {}
