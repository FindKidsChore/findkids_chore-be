import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import type { RateLimitPolicy } from './rate-limit.policies';

// Khóa metadata dùng chung giữa decorator và RateLimitInterceptor.
export const RATE_LIMIT_POLICY = 'findkids:rate-limit';

/**
 * Đánh dấu policy cho route và khai báo lỗi trên Swagger để Mobile sinh client.
 * Decorator không tự đếm lượt; interceptor sẽ đọc metadata để gọi service.
 */
export function RateLimited(policy: RateLimitPolicy) {
  // Cả lỗi hết quota (429) và Redis không sẵn sàng (503) đều có thời gian chờ.
  const headers = {
    'Retry-After': {
      description: 'Seconds before retrying the protected action',
      schema: { type: 'integer', minimum: 1 },
    },
  };
  // Mô tả response sau khi qua exception filter, gồm retryAfterSeconds trong body.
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
