import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { EmailService } from './email.service';
import { PushService } from './push.service';
import { SendEmailPayload, SendPushPayload } from '@findkids/ts-types';
import { ChoreOverdueProcessor } from './chore-overdue.processor';

@Processor('notifications')
export class NotificationProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationProcessor.name);

  constructor(
    private readonly emailService: EmailService,
    private readonly pushService: PushService,
    private readonly choreOverdue: ChoreOverdueProcessor,
  ) {
    super();
  }

  /**
   * Lắng nghe và xử lý tự động các Job được đẩy vào queue 'notifications' (BullMQ).
   * Phân loại công việc dựa vào tên của Job (job.name):
   * - `send-email`: Xử lý gửi thư hoặc OTP qua EmailService.
   * - `send-push`: Xử lý gửi thông báo nổi lên điện thoại qua PushService.
   *
   * @param job - Đối tượng Job của BullMQ, chứa loại job và dữ liệu payload.
   * @returns {Promise<any>}
   */
  async process(job: Job<any, any, string>): Promise<any> {
    this.logger.debug(
      `[Queue Worker] Processing job ${job.id} of type ${job.name}...`,
    );

    switch (job.name) {
      case 'chore-overdue':
        await this.choreOverdue.process(job.data.choreId, job.data.version);
        break;
      case 'send-email': {
        const emailPayload = job.data as SendEmailPayload;
        if (emailPayload.otp) {
          await this.emailService.sendOtpEmail(
            emailPayload.to,
            emailPayload.otp,
            emailPayload.language,
            emailPayload.userId,
          );
          break;
        }
        // Kiểm tra nếu là gửi OTP thì gọi hàm template riêng
        if (emailPayload.subject.includes('OTP')) {
          // Bóc tách OTP từ chuỗi HTML được gửi qua queue
          const match = emailPayload.html?.match(/<strong>(\d+)<\/strong>/);
          if (match && match[1]) {
            await this.emailService.sendOtpEmail(
              emailPayload.to,
              match[1],
              'vi',
            );
            break;
          }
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
