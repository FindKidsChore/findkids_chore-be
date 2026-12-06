import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { RedisService } from '../../shared/redis/redis.service';

/** Một bộ đếm đã có key, nhận cửa sổ theo giây từ RateLimitService. */
export interface RateLimitCounter {
  key: string;
  limit: number;
  seconds: number;
}

/**
 * Cửa sổ trượt dùng Redis sorted set: score = thời điểm nhận lượt (mili giây),
 * member = UUID của lượt. Dùng giờ Redis để các API instance không lệch đồng hồ.
 *
 * KEYS: danh sách key bộ đếm.
 * ARGV: [limit1, windowMs1, limit2, windowMs2, ..., requestUuid].
 *
 * Vòng 1: xóa lượt ngoài cửa sổ, kiểm tra tất cả bucket và lấy thời gian chờ lớn nhất.
 * Nếu có bucket đầy, trả số giây chờ (làm tròn lên), không ghi nhận lượt mới.
 * Vòng 2: chỉ khi tất cả còn chỗ mới thêm UUID vào từng bucket và đặt TTL dọn key.
 *
 * Toàn bộ script chạy nguyên tử: request đồng thời không thể chen giữa hai vòng.
 * Request bị từ chối không tăng bộ đếm hay gia hạn TTL. TTL chỉ dọn dữ liệu;
 * cửa sổ thực tế được xác định bằng score và ZREMRANGEBYSCORE.
 */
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
    // Kết nối riêng: giới hạn thời gian chờ mà không đổi cấu hình Redis của session/queue.
    // Không xếp lệnh khi offline, không retry từng request; mỗi lệnh chờ tối đa 1.500 ms.
    this.client = redis.getClient().duplicate({
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      commandTimeout: 1500,
    });
    // Tiếp nhận sự kiện lỗi của ioredis; lỗi consume vẫn được chuyển lên service
    // để trả 503 và ghi log chung, không cho request đi tiếp khi Redis lỗi.
    this.client.on('error', () => {});
  }

  /** Trả 0 nếu đã ghi nhận lượt; số dương là thời gian chờ tính bằng giây. */
  async consume(counters: RateLimitCounter[]): Promise<number> {
    // Chưa kết nối hoặc đang reconnect cũng phải từ chối, tránh bỏ lọt quota.
    if (this.client.status !== 'ready')
      throw new Error('Rate limit Redis unavailable');
    // Truyền key trước rồi đến từng cặp limit/windowMs theo đúng thứ tự Lua đọc.
    // UUID tránh ghi đè lượt khác có cùng thời điểm mili giây trong sorted set.
    const result = await this.client.eval(
      CONSUME_RATE_LIMIT,
      counters.length,
      ...counters.map(({ key }) => key),
      ...counters.flatMap(({ limit, seconds }) => [limit, seconds * 1000]),
      randomUUID(),
    );
    // Không chấp nhận kết quả bất thường như NaN, số âm hoặc số không nguyên.
    const retry = Number(result);
    if (!Number.isSafeInteger(retry) || retry < 0)
      throw new Error('Invalid rate limit result');
    return retry;
  }

  onModuleDestroy() {
    // Chỉ đóng kết nối duplicate do store sở hữu, không đóng client Redis dùng chung.
    this.client.disconnect();
  }
}
