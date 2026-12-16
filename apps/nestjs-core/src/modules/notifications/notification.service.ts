import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

import { SendEmailPayload, SendPushPayload } from '@findkids/ts-types';

/**
 * Service trung gian nằm ở Core Backend (API Server).
 * Nhiệm vụ duy nhất là đẩy các Job gửi Thông báo (Email, Push) vào hàng đợi BullMQ,
 * giảm thiểu thời gian phản hồi API (không phải đợi gửi xong thật).
 */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @InjectQueue('notifications') private readonly notificationQueue: Queue,
  ) {}

  /**
   * Đẩy yêu cầu gửi Email (OTP hoặc thư chung) vào hàng đợi (Queue).
   *
   * @param payload - Dữ liệu người nhận và nội dung (OTP).
   * @returns {Promise<void>}
   */
  async queueEmail(payload: SendEmailPayload) {
    await this.notificationQueue.add('send-email', payload, {
      attempts: 3, // Thử lại 3 lần nếu lỗi (mạng chập chờn)
      backoff: { type: 'exponential', delay: 2000 },
    });
    this.logger.log(`Queued email to ${payload.to}`);
  }

  /**
   * Đẩy yêu cầu gửi Push Notification tới thiết bị di động của User vào hàng đợi.
   * Worker sẽ móc nối Job này và gọi qua Firebase Admin SDK.
   *
   * @param payload - Dữ liệu gửi (userId, title, body, metadata...).
   * @returns {Promise<void>}
   */
  async queuePush(payload: SendPushPayload, jobId?: string) {
    // Store no device tokens in jobs: the worker resolves current recipients and
    // source existence at delivery time so profile deletion can invalidate them.
    await this.notificationQueue.add('send-push', payload, {
      ...(jobId ? { jobId, removeOnComplete: { age: 7 * 86400 } } : {}),
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
    });
    this.logger.log(`Queued push notification for User: ${payload.userId}`);
  }
}
