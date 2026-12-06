import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { RedisModule } from '../../shared/redis/redis.module';
import { RateLimitInterceptor } from './rate-limit.interceptor';
import { RateLimitService } from './rate-limit.service';
import { RateLimitStore } from './rate-limit.store';

// Đăng ký một lần ở AppModule; cung cấp service cho các luồng gọi nội bộ như gửi OTP.
@Global()
@Module({
  imports: [ConfigModule, RedisModule],
  providers: [
    RateLimitStore,
    RateLimitService,
    // Chạy sau guards; chỉ route có metadata @RateLimited mới bị kiểm tra quota.
    { provide: APP_INTERCEPTOR, useClass: RateLimitInterceptor },
  ],
  exports: [RateLimitService],
})
export class RateLimitModule {}
