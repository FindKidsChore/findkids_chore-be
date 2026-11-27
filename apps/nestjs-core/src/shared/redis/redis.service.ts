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

  /** Chỉ ghi key khi chưa tồn tại, dùng làm distributed lock có TTL. */
  async setIfAbsent(
    key: string,
    seconds: number,
    value: string,
  ): Promise<boolean> {
    const result = await this.redisClient.set(key, value, 'EX', seconds, 'NX');
    return result === 'OK';
  }

  /**
   * Get the value of a key from Redis
   */
  async get(key: string): Promise<string | null> {
    return this.redisClient.get(key);
  }

  /**
   * Delete a key or keys from Redis
   */
  async del(key: string | string[]): Promise<number> {
    if (Array.isArray(key)) {
      if (key.length === 0) return 0;
      return this.redisClient.del(...key);
    }
    return this.redisClient.del(key);
  }

  /** Thêm thành viên vào Redis Set và gia hạn TTL cho toàn bộ tập. */
  async addSetMember(
    key: string,
    member: string,
    seconds: number,
  ): Promise<boolean> {
    const results = await this.redisClient
      .multi()
      .sadd(key, member)
      .expire(key, seconds)
      .exec();
    return Number(results?.[0]?.[1] ?? 0) === 1;
  }

  async getSetMembers(key: string): Promise<string[]> {
    return this.redisClient.smembers(key);
  }

  async removeSetMember(key: string, member: string): Promise<number> {
    return this.redisClient.srem(key, member);
  }

  /**
   * Find keys matching a pattern in Redis
   */
  async keys(pattern: string): Promise<string[]> {
    const keys = new Set<string>();
    let cursor = '0';
    do {
      const [next, batch] = await this.redisClient.scan(cursor, 'MATCH', pattern, 'COUNT', 200);
      for (const key of batch) keys.add(key);
      cursor = next;
    } while (cursor !== '0');
    return [...keys];
  }

  async getMany(keys: string[]): Promise<(string | null)[]> {
    const values: (string | null)[] = [];
    for (let i = 0; i < keys.length; i += 200) {
      values.push(...await this.redisClient.mget(...keys.slice(i, i + 200)));
    }
    return values;
  }

  /**
   * Set online presence for a user's socket
   */
  async setPresence(userId: string, socketId: string): Promise<void> {
    // Add socketId to a set of sockets for this user
    await this.redisClient.sadd(`presence:user:${userId}:sockets`, socketId);
  }

  /**
   * Remove online presence for a user's socket
   */
  async removePresence(userId: string, socketId: string): Promise<void> {
    await this.redisClient.srem(`presence:user:${userId}:sockets`, socketId);
  }

  /**
   * Check if a user is online (has at least 1 socket connected)
   */
  async isOnline(userId: string): Promise<boolean> {
    const sockets = await this.redisClient.scard(
      `presence:user:${userId}:sockets`,
    );
    return sockets > 0;
  }

  /**
   * Get underlying ioredis client
   */
  getClient(): Redis {
    return this.redisClient;
  }
}
