import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'staging', 'production'])
    .default('development'),
  AI_GRPC_URL: z.string().default('localhost:50051'),
  TWO_TIER_VISION: z.enum(['true', 'false']).default('false'),
  TWO_TIER_CHORE_TYPES: z.string().default('MAKE_BED,CLEAN_DESK,WASH_DISHES'),
  AI_REQUEST_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(60000)
    .default(10000),
  AI_APPROVAL_THRESHOLD: z.coerce.number().gt(0).max(1).default(0.8),
  DATABASE_URL: z.string().url(),
  MONGO_URI: z
    .string()
    .url()
    .default(
      'mongodb://admin:admin_secret@localhost:27018/findkids_ai?authSource=admin',
    ),
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().default(6379),
  RESEND_API_KEY: z.string().default(''),
  // JWT_SECRET: z
  //   .string()
  //   .min(10, 'JWT Secret must be at least 10 characters long')
  //   .default('super_secret_dev_key_123!'),
  PORT: z.coerce.number().default(3000),
  GOOGLE_CLIENT_ID: z.string().default(''),
  CLOUD_REGION: z.string().default('ap-southeast-1'),
  CLOUD_ACCESS_KEY_ID: z.string().default(''),
  CLOUD_SECRET_ACCESS_KEY: z.string().default(''),
  CLOUD_BUCKET_NAME: z.string().default(''),
  CLOUDFRONT_URL: z.string().default(''),

  // WebRTC LiveKit
  LIVEKIT_URL: z.string().url().default('wss://livekit.findkids.com'),
  LIVEKIT_API_KEY: z.string().default(''),
  LIVEKIT_API_SECRET: z.string().default(''),
});

export type EnvConfig = z.infer<typeof envSchema>;

// Hàm validate tự động được gọi bởi @nestjs/config
export function validateEnv(config: Record<string, unknown>) {
  const parsed = envSchema.safeParse(config);

  if (!parsed.success) {
    console.error(
      '❌ Môi trường (Environment Variables) bị cấu hình sai:',
      parsed.error.format(),
    );
    throw new Error(
      'Cấu hình biến môi trường không hợp lệ. Vui lòng kiểm tra lại file .env',
    );
  }

  return parsed.data;
}
