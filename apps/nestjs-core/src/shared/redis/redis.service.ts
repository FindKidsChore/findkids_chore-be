import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly redisClient: Redis;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('REDIS_HOST', 'localhost');
    const port = this.configService.get<number>('REDIS_PORT', 6379);
    
    this.redisClient = new Redis({
      host,
      port,
    });

    this.redisClient.on('connect', () => {
      this.logger.log(`Connected to Redis at ${host}:${port}`);
    });

    this.redisClient.on('error', (err) => {
      this.logger.error(`Redis connection error: ${err.message}`);
    });
  }

  onModuleDestroy() {
    this.redisClient.disconnect();
  }

  /**
   * Set a key-value pair in Redis with an expiration time in seconds
   */
  async setEx(key: string, seconds: number, value: string): Promise<'OK'> {
    return this.redisClient.setex(key, seconds, value);
  }

  /**
   * Get the value of a key from Redis
   */
  async get(key: string): Promise<string | null> {
    return this.redisClient.get(key);
  }
}
