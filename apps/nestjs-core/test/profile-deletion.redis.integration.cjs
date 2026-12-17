const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const Redis = require('ioredis');
require('ts-node').register({
  project: path.resolve(__dirname, '../tsconfig.json'),
  transpileOnly: true,
});
const { RedisService } = require('../src/shared/redis/redis.service');
const {
  ProfileDeletionCleanupService,
} = require('../src/modules/family/profile-deletion-cleanup.service');
test(
  'Redis: removes all fixture sessions/presence and retains another user keys',
  { timeout: 15000 },
  async () => {
    const raw = new Redis({
      host: '127.0.0.1',
      port: 6379,
      lazyConnect: true,
      connectTimeout: 1000,
      retryStrategy: null,
      maxRetriesPerRequest: 1,
    });
    const id = randomUUID(),
      other = randomUUID();
    const keys = [
      `jwt:public_key:${id}:one`,
      `jwt:public_key:${id}:two`,
      `jwt:session_meta:${id}:one`,
      `jwt:public_key:${id}`,
      `jwt:session_meta:${id}`,
      `presence:user:${id}:sockets`,
    ];
    const untouched = `jwt:public_key:${other}:one`;
    try {
      await raw.connect();
      for (const key of [...keys, untouched])
        await raw.set(key, 'fixture', 'EX', 60);
      const redis = Object.assign(Object.create(RedisService.prototype), {
        redisClient: raw,
      });
      const service = new ProfileDeletionCleanupService({}, redis, {}, {}, {});
      await service.purgeSessions(id);
      for (const key of keys) assert.equal(await raw.exists(key), 0);
      assert.equal(await raw.get(untouched), 'fixture');
    } finally {
      if (raw.status === 'ready') await raw.del(...keys, untouched);
      raw.disconnect();
    }
  },
);
