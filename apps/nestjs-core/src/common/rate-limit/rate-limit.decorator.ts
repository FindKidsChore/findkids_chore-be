import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import type { RateLimitPolicy } from './rate-limit.policies';

export const RATE_LIMIT_POLICY = 'findkids:rate-limit';

export function RateLimited(policy: RateLimitPolicy) {
  const headers = {
    'Retry-After': {
      description: 'Seconds before retrying the protected action',
      schema: { type: 'integer', minimum: 1 },
    },
  };
  const schema = {
    type: 'object',
    properties: {
      statusCode: { type: 'integer' },
      timestamp: { type: 'string', format: 'date-time' },
      path: { type: 'string' },
      message: { type: 'string' },
      error: { type: 'string' },
      retryAfterSeconds: { type: 'integer', minimum: 1 },
    },
    required: ['statusCode', 'message', 'retryAfterSeconds'],
  } as const;
  return applyDecorators(
    SetMetadata(RATE_LIMIT_POLICY, policy),
    ApiResponse({
      status: 429,
      description:
        'RATE_LIMIT_EXCEEDED: shared Redis rolling-window limit reached',
      headers,
      schema: { ...schema, required: [...schema.required] },
    }),
    ApiResponse({
      status: 503,
      description:
        'RATE_LIMIT_UNAVAILABLE: retry when rate limit storage recovers',
      headers,
      schema: { ...schema, required: [...schema.required] },
    }),
  );
}
