import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  AI_GRPC_URL: z.string().default('localhost:50051'),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(100).max(60000).default(10000),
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
  WORKER_PORT: z.coerce.number().default(3001),
  FIREBASE_PROJECT_ID: z.string().default(''),
  FIREBASE_CLIENT_EMAIL: z.string().default(''),
  FIREBASE_PRIVATE_KEY_B64: z.string().default(''),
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
