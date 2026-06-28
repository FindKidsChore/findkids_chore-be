import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

export interface SendEmailPayload {
  to: string;
  subject: string;
  text?: string;
  html?: string;
}

export interface SendPushPayload {
  userId: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @InjectQueue('notifications') private readonly notificationQueue: Queue,
  ) {}

  /**
   * Đẩy yêu cầu gửi Email vào hàng đợi (Queue)
   */
  async queueEmail(payload: SendEmailPayload) {
    await this.notificationQueue.add('send-email', payload, {
      attempts: 3, // Thử lại 3 lần nếu lỗi (mạng chập chờn)
      backoff: { type: 'exponential', delay: 2000 },
    });
    this.logger.log(`Queued email to ${payload.to}`);
  }

  /**
   * Đẩy yêu cầu gửi Push Notification vào hàng đợi (Queue)
   */
  async queuePush(payload: SendPushPayload) {
    await this.notificationQueue.add('send-push', payload, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
    });
    this.logger.log(`Queued push notification for User: ${payload.userId}`);
  }
}
