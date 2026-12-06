import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  RATE_LIMIT_POLICIES,
  type RateLimitPolicy,
  type RateLimitScope,
} from './rate-limit.policies';
import { RateLimitStore } from './rate-limit.store';
import { rateLimitEmail } from './rate-limit.identity';

// Route công khai có thể chỉ có IP/email; route đã đăng nhập có thêm user/family.
export type RateLimitIdentities = Partial<Record<RateLimitScope, string>>;

/** Chuyển policy thành bộ đếm và ánh xạ kết quả Redis sang lỗi HTTP. */
@Injectable()
export class RateLimitService {
  private readonly logger = new Logger(RateLimitService.name);

  constructor(private readonly store: RateLimitStore) {}

  // Dùng được từ interceptor và trực tiếp trong service, ví dụ AuthService.sendOtp.
  // Lượt đã chấp nhận vẫn được tính nếu nghiệp vụ phía sau thất bại.
  async enforce(
    policy: RateLimitPolicy,
    identities: RateLimitIdentities,
  ): Promise<void> {
    // Một policy có thể yêu cầu đồng thời nhiều bộ đếm (IP, email, user, family).
    const counters = RATE_LIMIT_POLICIES[policy].flatMap(
      ({ scope, limit, seconds }) => {
        const identity =
          scope === 'email'
            ? rateLimitEmail(identities.email)
            : identities[scope];
        if (!identity) {
          // Không cho phép bỏ qua quota bắt buộc khi thiếu user/family đã xác thực
          // hoặc thiếu email của luồng gửi OTP.
          if (
            scope === 'user' ||
            scope === 'family' ||
            policy === 'otpDelivery'
          ) {
            throw new UnauthorizedException('RATE_LIMIT_IDENTITY_REQUIRED');
          }
          // Với policy công khai, email thiếu/sai có thể bỏ bucket email;
          // bucket IP vẫn được kiểm tra và DTO tiếp tục xử lý dữ liệu không hợp lệ.
          return [];
        }
        // Hash định danh để key không chứa IP/email gốc. Đây không phải mã hóa;
        // mật khẩu, PIN và token không được dùng làm định danh cho bộ đếm.
        const digest = createHash('sha256').update(identity).digest('hex');
        return [
          {
            // Tách theo policy + scope + cửa sổ; các route cùng policy chia sẻ quota.
            key: `api-rate:v1:${policy}:${scope}:${seconds}:${digest}`,
            limit,
            seconds,
          },
        ];
      },
    );
    let retry: number;
    try {
      retry = await this.store.consume(counters);
    } catch {
      // Redis lỗi thì từ chối thao tác được bảo vệ (503), không bỏ qua giới hạn.
      // Log chung để tránh lộ định danh hoặc thông tin kết nối Redis.
      this.logger.warn(
        'Rate limit storage unavailable; protected action refused',
      );
      throw new HttpException(
        {
          message: 'RATE_LIMIT_UNAVAILABLE',
          error: 'Service Unavailable',
          retryAfterSeconds: 3,
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    // 0: đã ghi nhận lượt và được đi tiếp; > 0: số giây phải đợi, trả lỗi 429.
    // Exception filter chuyển retryAfterSeconds thành cả header Retry-After.
    if (retry > 0) {
      throw new HttpException(
        {
          message: 'RATE_LIMIT_EXCEEDED',
          error: 'Too Many Requests',
          retryAfterSeconds: retry,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
