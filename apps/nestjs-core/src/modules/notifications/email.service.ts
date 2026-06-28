import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import { SendEmailPayload } from './notification.service';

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

      const { data, error } = await this.resend.emails.send({
        from: 'FindKids Chore <onboarding@resend.dev>', // Thay bằng domain thật sau này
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
    const html = `
      <div style="font-family: Arial, sans-serif; padding: 20px;">
        <h2>FindKids Chore - Xác thực tài khoản</h2>
        <p>Mã xác thực (OTP) của bạn là:</p>
        <h1 style="color: #4CAF50; letter-spacing: 5px;">${otp}</h1>
        <p>Mã này sẽ hết hạn sau 10 phút. Vui lòng không chia sẻ mã này cho bất kỳ ai.</p>
      </div>
    `;

    // Lưu ý: Không ném vào Queue ở đây, gọi thẳng logic Send (để processor gọi)
    await this.sendEmail({
      to: email,
      subject: 'Mã xác thực OTP - FindKids Chore',
      html,
    });
  }
}
