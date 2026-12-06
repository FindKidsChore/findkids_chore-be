import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { RedisService } from '../../shared/redis/redis.service';

export interface RateLimitCounter {
  key: string;
  limit: number;
  seconds: number;
}

// Redis time and one atomic script keep rolling windows consistent across API
// instances. Rejected requests neither consume another bucket nor extend a ban.
export const CONSUME_RATE_LIMIT = `
local time = redis.call('TIME')
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
local retry = 0
for i, key in ipairs(KEYS) do
  local limit = tonumber(ARGV[i * 2 - 1])
  local window = tonumber(ARGV[i * 2])
  redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
  if redis.call('ZCARD', key) >= limit then
    local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
    retry = math.max(retry, tonumber(oldest[2]) + window - now)
  end
end
if retry > 0 then return math.ceil(retry / 1000) end
for i, key in ipairs(KEYS) do
  local window = tonumber(ARGV[i * 2])
  redis.call('ZADD', key, now, ARGV[#KEYS * 2 + 1])
  redis.call('PEXPIRE', key, window)
end
return 0
`;

@Injectable()
export class RateLimitStore implements OnModuleDestroy {
  private readonly client: Redis;

  constructor(redis: RedisService) {
    // Bound failures without changing session/queue Redis client behavior.
    this.client = redis.getClient().duplicate({
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      commandTimeout: 1500,
    });
    this.client.on('error', () => {});
  }

  async consume(counters: RateLimitCounter[]): Promise<number> {
    if (this.client.status !== 'ready')
      throw new Error('Rate limit Redis unavailable');
    const result = await this.client.eval(
      CONSUME_RATE_LIMIT,
      counters.length,
      ...counters.map(({ key }) => key),
      ...counters.flatMap(({ limit, seconds }) => [limit, seconds * 1000]),
      randomUUID(),
    );
    const retry = Number(result);
    if (!Number.isSafeInteger(retry) || retry < 0)
      throw new Error('Invalid rate limit result');
    return retry;
  }

  onModuleDestroy() {
    this.client.disconnect();
  }
}
