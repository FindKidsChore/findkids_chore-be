import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import { SendEmailPayload } from '@findkids/ts-types';
import { render } from '@react-email/render';
import { OtpEmail } from './templates/otp-email';
import { otpCopy } from './localization';
import { PrismaService } from '../../shared/prisma/prisma.service';

@Injectable()
export class EmailService {
  private readonly resend: Resend;
  private readonly logger = new Logger(EmailService.name);

  /**
   * Khởi tạo EmailService và kết nối với dịch vụ Resend.
   * Lấy API Key từ biến môi trường `RESEND_API_KEY`.
   * @param configService - Service quản lý cấu hình môi trường của NestJS.
   */
  constructor(
    private configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const apiKey = this.configService.get<string>('RESEND_API_KEY');
    this.resend = new Resend(apiKey);
  }

  /**
   * Xử lý lệnh gửi Email thực tế qua API của nhà cung cấp Resend.
   * Nếu không tìm thấy cấu hình `RESEND_API_KEY`, hệ thống sẽ giả lập (Mock) gửi email
   * và in nội dung ra console (phục vụ cho quá trình phát triển/testing).
   *
   * @param payload - Đối tượng chứa thông tin gửi email bao gồm người nhận (`to`), tiêu đề (`subject`), và nội dung (`html` hoặc `text`).
   * @throws {Error} Ném ra lỗi nếu API Resend trả về lỗi hoặc quá trình gửi gặp sự cố mạng.
   * @returns {Promise<void>} Trả về Promise hoàn thành khi email đã được đưa vào hàng đợi gửi của Resend.
   */
  async sendEmail(payload: SendEmailPayload): Promise<void> {
    try {
      this.logger.log(`Sending email to ${payload.to}...`);

      const apiKey = this.configService.get<string>('RESEND_API_KEY');

      if (!apiKey) {
        this.logger.warn(
          `[MOCK EMAIL] RESEND_API_KEY is not configured. Mocking email delivery.`,
        );
        return;
      }

      const { data, error } = await this.resend.emails.send({
        from: 'FindKids Chore <onboarding@finkidschore.site>', // Đã cập nhật sang domain thật của dự án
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
   * Hàm tiện ích (Wrapper): Render giao diện React-Email và gửi mã OTP qua Email.
   * Hàm này sẽ render component `OtpEmail` thành chuỗi HTML chuẩn và gọi thẳng `sendEmail` để thực hiện gửi.
   *
   * @param email - Địa chỉ email của người nhận (Ví dụ: phụ huynh đăng ký tài khoản).
   * @param otp - Mã xác thực OTP gồm 6 chữ số cần gửi.
   * @returns {Promise<void>} Trả về Promise hoàn thành sau khi quá trình gửi qua Resend kết thúc.
   *
   * @note Không đẩy job vào BullMQ tại hàm này, vì bản thân hàm này được thiết kế
   * để Worker (Processor) gọi khi đã ở sẵn trong môi trường nền chạy ẩn.
   */
  async sendOtpEmail(
    email: string,
    otp: string,
    fallback?: string,
    userId?: string,
  ): Promise<void> {
    const user = userId
      ? await this.prisma.user.findUnique({
          where: { id: userId },
          select: { language: true, role: true },
        })
      : null;
    const language = user?.role === 'KID' ? 'vi' : (user?.language ?? fallback);
    const html = await render(OtpEmail({ otpCode: otp, language }));

    // Gọi thẳng logic SendEmail
    await this.sendEmail({
      to: email,
      subject: otpCopy(language).subject,
      html,
    });
  }
}
