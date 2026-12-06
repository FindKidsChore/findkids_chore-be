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

export type RateLimitIdentities = Partial<Record<RateLimitScope, string>>;

@Injectable()
export class RateLimitService {
  private readonly logger = new Logger(RateLimitService.name);

  constructor(private readonly store: RateLimitStore) {}

  async enforce(
    policy: RateLimitPolicy,
    identities: RateLimitIdentities,
  ): Promise<void> {
    const counters = RATE_LIMIT_POLICIES[policy].flatMap(
      ({ scope, limit, seconds }) => {
        const identity =
          scope === 'email'
            ? rateLimitEmail(identities.email)
            : identities[scope];
        if (!identity) {
          if (
            scope === 'user' ||
            scope === 'family' ||
            policy === 'otpDelivery'
          ) {
            throw new UnauthorizedException('RATE_LIMIT_IDENTITY_REQUIRED');
          }
          return [];
        }
        // No raw email, IP, PIN, token or client-provided user IDs in Redis keys.
        const digest = createHash('sha256').update(identity).digest('hex');
        return [
          {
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
