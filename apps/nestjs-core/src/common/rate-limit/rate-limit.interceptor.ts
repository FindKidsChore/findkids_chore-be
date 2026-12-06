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

@Injectable()
export class RateLimitInterceptor implements NestInterceptor {
  private readonly trustedProxies;

  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimitService,
    config: ConfigService,
  ) {
    this.trustedProxies = trustedProxyList(
      config.get<string>('RATE_LIMIT_TRUSTED_PROXY_CIDRS', ''),
    );
  }

  async intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() !== 'http') return next.handle();
    const policy = this.reflector.getAllAndOverride<RateLimitPolicy>(
      RATE_LIMIT_POLICY,
      [context.getHandler(), context.getClass()],
    );
    if (!policy) return next.handle();
    // Interceptors run after JWT and role guards. Identity comes only from the
    // verified server context, never body.userId/body.familyId or decoded tokens.
    const request = context
      .switchToHttp()
      .getRequest<
        Request & { user?: { id?: string; familyId?: string | null } }
      >();
    const body: unknown = request.body;
    const email =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as { email?: unknown }).email
        : undefined;
    await this.limiter.enforce(policy, {
      ip: rateLimitIp(request, this.trustedProxies),
      email: rateLimitEmail(email),
      user: request.user?.id,
      family: request.user?.familyId ?? undefined,
    });
    return next.handle();
  }
}
