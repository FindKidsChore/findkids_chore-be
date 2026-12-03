import { RedisService } from './redis.service';

it('follows the SCAN cursor, dedupes returned keys, and reads metadata in batches', async () => {
  const scan = jest.fn()
    .mockResolvedValueOnce(['42', ['k1', 'k2']])
    .mockResolvedValueOnce(['0', ['k2', 'k3']]);
  const mget = jest.fn(async (...keys: string[]) => keys);
  const service = Object.assign(Object.create(RedisService.prototype), {redisClient:{scan,mget}}) as RedisService;
  expect(await service.keys('session:*')).toEqual(['k1','k2','k3']);
  expect(scan.mock.calls[1][0]).toBe('42');
  const keys = Array.from({length:201}, (_,i)=>String(i));
  expect(await service.getMany(keys)).toEqual(keys);
  expect(mget.mock.calls.map(args=>args.length)).toEqual([200,1]);
});
