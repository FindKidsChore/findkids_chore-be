import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import { SendEmailPayload } from '@findkids/ts-types';
import { render } from '@react-email/render';
import { OtpEmail } from './templates/otp-email';

@Injectable()
export class EmailService {
  private readonly resend: Resend;
  private readonly logger = new Logger(EmailService.name);

  constructor(private configService: ConfigService) {
    const apiKey = this.configService.get<string>('RESEND_API_KEY');
    this.resend = new Resend(apiKey);
  }

  /**
   * Xử lý lệnh gửi Email thật sự qua API Resend
   */
  async sendEmail(payload: SendEmailPayload): Promise<void> {
    try {
      this.logger.log(`Sending email to ${payload.to}...`);

      const apiKey = this.configService.get<string>('RESEND_API_KEY');

      // LOG CONTENT FOR DEV/TESTING (Để bạn thấy OTP ngay cả khi Resend lỗi)
      this.logger.log(
        `[EMAIL CONTENT TO ${payload.to}]: ${payload.html || payload.text}`,
      );

      if (!apiKey) {
        this.logger.warn(
          `[MOCK EMAIL] RESEND_API_KEY is not configured. Mocking email delivery.`,
        );
        return;
      }

      const { data, error } = await this.resend.emails.send({
        from: 'FindKids Chore <onboarding@rumlongan.id.vn>', // Đã cập nhật sang domain thật của bạn
        to: payload.to,
        subject: payload.subject,
        html: payload.html || `<p>${payload.text}</p>`,
      });

      if (error) {
        this.logger.error(`Resend API Error: ${error.message}`);
        throw new Error(error.message);
      }

      this.logger.log(`Email sent successfully! ID: ${data?.id}`);
    } catch (error) {
      this.logger.error(`Failed to send email to ${payload.to}`, error.stack);
      throw error;
    }
  }

  /**
   * Template tiện ích: Gửi OTP
   */
  async sendOtpEmail(email: string, otp: string) {
    const html = await render(OtpEmail({ otpCode: otp }));

    // Lưu ý: Không ném vào Queue ở đây, gọi thẳng logic Send (để processor gọi)
    await this.sendEmail({
      to: email,
      subject: 'Mã xác thực OTP - FindKids Chore',
      html,
    });
  }
}
