import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { EmailService } from './email.service';
import { PushService } from './push.service';
import { SendEmailPayload, SendPushPayload } from './notification.service';

@Processor('notifications')
export class NotificationProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationProcessor.name);

  constructor(
    private readonly emailService: EmailService,
    private readonly pushService: PushService,
  ) {
    super();
  }

  /**
   * Phương thức process() sẽ tự động bốc các job từ queue ra chạy
   */
  async process(job: Job<any, any, string>): Promise<any> {
    this.logger.debug(
      `[Queue Worker] Processing job ${job.id} of type ${job.name}...`,
    );

    switch (job.name) {
      case 'send-email': {
        const emailPayload = job.data as SendEmailPayload;
        // Kiểm tra nếu là gửi OTP thì gọi hàm template riêng
        if (emailPayload.subject.includes('OTP')) {
          // Bóc tách OTP từ HTML hoặc Text (Ở cấu trúc hiện tại ta gọi luôn sendEmail gốc cho tiện)
          // Để linh hoạt, ta chỉ truyền payload gốc. Service đẩy vào Queue đã render HTML sẵn.
        }
        await this.emailService.sendEmail(emailPayload);
        break;
      }

      case 'send-push': {
        const pushPayload = job.data as SendPushPayload;
        await this.pushService.sendPushNotification(pushPayload);
        break;
      }

      default:
        this.logger.warn(`[Queue Worker] Unknown job type: ${job.name}`);
    }
  }
}
