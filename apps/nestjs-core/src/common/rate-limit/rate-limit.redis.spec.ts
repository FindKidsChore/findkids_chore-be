import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import Redis from 'ioredis';
import { RateLimitStore } from './rate-limit.store';
import { RedisService } from '../../shared/redis/redis.service';

// Integration test chỉ bật khi chỉ định Redis fixture ở localhost.
// Không có biến này thì bỏ qua suite, tránh kết nối nhầm môi trường khác.
const url = process.env.RATE_LIMIT_TEST_REDIS_URL;
if (
  url &&
  !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname)
) {
  throw new Error(
    'Rate limit integration tests require an explicit localhost Redis fixture',
  );
}

(url ? describe : describe.skip)(
  'Rate limit Redis atomicity (real fixture)',
  () => {
    // Prefix riêng cho mỗi lần chạy: dọn đúng key của suite, không FLUSHDB.
    const prefix = `rate-limit-fixture:${randomUUID()}:`;
    const clients: Redis[] = [];
    const stores: RateLimitStore[] = [];
    const key = (name: string) => `${prefix}${name}`;

    beforeAll(async () => {
      // Hai kết nối Redis thật mô phỏng hai API instance cùng sử dụng một quota.
      for (let i = 0; i < 2; i++) {
        const store = new RateLimitStore({
          getClient: () => ({
            duplicate: (options) => {
              const client = new Redis(url!, options);
              clients.push(client);
              return client;
            },
          }),
        } as unknown as RedisService);
        stores.push(store);
      }
      await Promise.all(
        clients.map((client) =>
          client.status === 'ready' ? Promise.resolve() : once(client, 'ready'),
        ),
      );
    }, 10000);

    afterAll(async () => {
      if (clients[0]?.status === 'ready') {
        const keys = await clients[0].keys(`${prefix}*`);
        if (keys.length) await clients[0].del(...keys);
      }
      stores.forEach((store) => store.onModuleDestroy());
    });

    it('allows exactly the shared quota across concurrent instances', async () => {
      const results = await Promise.all(
        Array.from({ length: 30 }, (_, index) =>
          stores[index % 2].consume([
            { key: key('concurrent'), limit: 3, seconds: 60 },
          ]),
        ),
      );
      expect(results.filter((retry) => retry === 0)).toHaveLength(3);
      expect(results.filter((retry) => retry > 0)).toHaveLength(27);
      expect(await clients[0].zcard(key('concurrent'))).toBe(3);
      expect(await clients[0].pttl(key('concurrent'))).toBeGreaterThan(0);
    });

    // Bucket thứ hai đầy thì bucket thứ nhất cũng không bị trừ lượt;
    // việc gửi tiếp request bị chặn không làm kéo dài thời gian chờ.
    it('rejects all buckets atomically without extending TTL', async () => {
      await stores[0].consume([{ key: key('full'), limit: 1, seconds: 60 }]);
      const ttl = await clients[0].pttl(key('full'));
      expect(
        await stores[1].consume([
          { key: key('fresh'), limit: 5, seconds: 60 },
          { key: key('full'), limit: 1, seconds: 60 },
        ]),
      ).toBeGreaterThan(0);
      expect(await clients[0].exists(key('fresh'))).toBe(0);
      expect(await clients[0].pttl(key('full'))).toBeLessThanOrEqual(ttl);
    });

    it('expires rolling entries and separates users', async () => {
      const [seconds, micros] = await clients[0].time();
      const now = Number(seconds) * 1000 + Math.floor(Number(micros) / 1000);
      await clients[0].zadd(key('expired'), now - 61000, 'old');
      expect(
        await stores[0].consume([
          { key: key('expired'), limit: 1, seconds: 60 },
        ]),
      ).toBe(0);
      expect(
        await stores[1].consume([
          { key: key('another-user'), limit: 1, seconds: 60 },
        ]),
      ).toBe(0);
      expect(await clients[0].zcard(key('expired'))).toBe(1);
    });

    // Chờ thời gian thật vì Lua dùng TIME của Redis, không dùng đồng hồ giả của Jest.
    it('allows a retry after the real Redis window has elapsed', async () => {
      const counter = { key: key('short-window'), limit: 1, seconds: 1 };
      expect(await stores[0].consume([counter])).toBe(0);
      expect(await stores[1].consume([counter])).toBe(1);
      await delay(1100);
      expect(await stores[1].consume([counter])).toBe(0);
    });

    // Đặt cuối suite vì test này chủ động đóng một kết nối đang dùng.
    it('refuses protected work after the Redis connection closes', async () => {
      stores[1].onModuleDestroy();
      await expect(
        stores[1].consume([{ key: key('offline'), limit: 1, seconds: 60 }]),
      ).rejects.toThrow();
    });
  },
);
