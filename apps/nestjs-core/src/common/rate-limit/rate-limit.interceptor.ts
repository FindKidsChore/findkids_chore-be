import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { RATE_LIMIT_POLICY } from './rate-limit.decorator';
import {
  rateLimitEmail,
  rateLimitIp,
  trustedProxyList,
} from './rate-limit.identity';
import type { RateLimitPolicy } from './rate-limit.policies';
import { RateLimitService } from './rate-limit.service';

/** Nối metadata trên controller với bộ đếm Redis trước khi chạy nghiệp vụ. */
@Injectable()
export class RateLimitInterceptor implements NestInterceptor {
  private readonly trustedProxies;

  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimitService,
    config: ConfigService,
  ) {
    // Đọc một lần khi khởi tạo; cấu hình CIDR sai sẽ được phát hiện ngay tại đây.
    this.trustedProxies = trustedProxyList(
      config.get<string>('RATE_LIMIT_TRUSTED_PROXY_CIDRS', ''),
    );
  }

  async intercept(context: ExecutionContext, next: CallHandler) {
    // Module chỉ giới hạn HTTP; không áp dụng cho Socket.IO hoặc gRPC.
    if (context.getType() !== 'http') return next.handle();
    // Policy ở method được ưu tiên hơn policy ở class.
    const policy = this.reflector.getAllAndOverride<RateLimitPolicy>(
      RATE_LIMIT_POLICY,
      [context.getHandler(), context.getClass()],
    );
    // Interceptor đăng ký toàn cục nhưng chỉ xử lý route có @RateLimited.
    if (!policy) return next.handle();
    // Guard chạy trước interceptor: user/family lấy từ ngữ cảnh đã xác thực,
    // không lấy body.userId/body.familyId hay token chỉ mới decode mà chưa verify.
    const request = context
      .switchToHttp()
      .getRequest<
        Request & { user?: { id?: string; familyId?: string | null } }
      >();
    // Pipe validation chưa chạy ở bước này nên phải coi body là dữ liệu chưa tin cậy.
    // Chỉ đọc email nếu body là object; service sẽ chuẩn hóa lại trước khi tạo key.
    const body: unknown = request.body;
    const email =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as { email?: unknown }).email
        : undefined;
    // Chờ kiểm tra xong mới gọi handler: request bị chặn chưa chạy nghiệp vụ.
    await this.limiter.enforce(policy, {
      ip: rateLimitIp(request, this.trustedProxies),
      email: rateLimitEmail(email),
      user: request.user?.id,
      family: request.user?.familyId ?? undefined,
    });
    return next.handle();
  }
}
