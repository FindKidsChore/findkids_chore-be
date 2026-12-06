import {
  INestApplication,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuthController } from '../src/modules/auth/auth.controller';
import { AuthService } from '../src/modules/auth/auth.service';
import { JwtAuthGuard } from '../src/modules/auth/strategies/jwt-auth.guard';
import { RateLimitModule } from '../src/common/rate-limit/rate-limit.module';
import { RateLimitStore } from '../src/common/rate-limit/rate-limit.store';
import { HttpExceptionFilter } from '../src/shared/filters/http-exception.filter';
import { RedisService } from '../src/shared/redis/redis.service';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';

@Injectable()
class FixtureAuth implements CanActivate {
  canActivate(context: ExecutionContext) {
    context.switchToHttp().getRequest().user = {
      id: 'verified-parent',
      familyId: 'verified-family',
    };
    return true;
  }
}

describe('HTTP rate limit contract (mock Redis boundary)', () => {
  let app: INestApplication;
  const consume = jest.fn();
  const login = jest.fn().mockResolvedValue({ ok: true });
  const verifyParentPin = jest.fn().mockResolvedValue({ success: true });

  beforeAll(async () => {
    const config = new ConfigService({
      NODE_ENV: 'production',
      RATE_LIMIT_TRUSTED_PROXY_CIDRS: '',
    });
    const module = await Test.createTestingModule({
      imports: [RateLimitModule],
      controllers: [AuthController],
      providers: [
        { provide: ConfigService, useValue: config },
        { provide: AuthService, useValue: { login, verifyParentPin } },
      ],
    })
      .overrideProvider(RateLimitStore)
      .useValue({ consume })
      .overrideProvider(RedisService)
      .useValue({})
      .overrideProvider(ConfigService)
      .useValue(config)
      .overrideGuard(JwtAuthGuard)
      .useClass(FixtureAuth)
      .compile();
    app = module.createNestApplication({ logger: false });
    app.useGlobalFilters(new HttpExceptionFilter(config));
    await app.init();
  });
  afterAll(async () => app?.close());
  beforeEach(() => {
    consume.mockReset().mockResolvedValue(0);
    login.mockClear();
    verifyParentPin.mockClear();
  });

  it('preserves successful login and exposes 429 with Retry-After before controller work', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'person@example.test', password: 'fixture' })
      .expect(200);
    consume.mockResolvedValueOnce(60);
    const denied = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'person@example.test', password: 'fixture' })
      .expect(429);
    expect(denied.headers['retry-after']).toBe('60');
    expect(denied.body).toMatchObject({
      statusCode: 429,
      retryAfterSeconds: 60,
      error: 'Too Many Requests',
    });
    expect(login).toHaveBeenCalledTimes(1);
  });

  it('uses authenticated PIN scope rather than body userId', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/parent/verify-pin')
      .send({ pin: '123456', userId: 'forged' })
      .expect(200);
    expect(consume.mock.calls[0][0]).toEqual([
      expect.objectContaining({
        key: expect.stringContaining('pinVerify:user:300:'),
      }),
    ]);
    expect(verifyParentPin).toHaveBeenCalledWith(
      'verified-parent',
      expect.any(Object),
    );
  });

  it('returns retryable 503 instead of allowing protected work during an outage', async () => {
    consume.mockRejectedValueOnce(new Error('fixture outage'));
    const denied = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'person@example.test' })
      .expect(503);
    expect(denied.headers['retry-after']).toBe('3');
    expect(denied.body.retryAfterSeconds).toBe(3);
    expect(login).not.toHaveBeenCalled();
  });
});

const redisUrl = process.env.RATE_LIMIT_TEST_REDIS_URL;
if (
  redisUrl &&
  !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(redisUrl).hostname)
) {
  throw new Error(
    'HTTP rate limit integration tests require a localhost Redis fixture',
  );
}

(redisUrl ? describe : describe.skip)(
  'HTTP rate limits across API instances (real Redis)',
  () => {
    const apps: INestApplication[] = [];
    const clients: Redis[] = [];
    const email = `rate-fixture-${randomUUID()}@example.test`;
    const peers = ['198.51.100.71', '198.51.100.72'];
    const login = jest.fn().mockResolvedValue({ ok: true });

    beforeAll(async () => {
      const config = new ConfigService({
        NODE_ENV: 'production',
        RATE_LIMIT_TRUSTED_PROXY_CIDRS: '127.0.0.1/32',
      });
      for (let i = 0; i < 2; i++) {
        const module = await Test.createTestingModule({
          imports: [RateLimitModule],
          controllers: [AuthController],
          providers: [{ provide: AuthService, useValue: { login } }],
        })
          .overrideProvider(ConfigService)
          .useValue(config)
          .overrideProvider(RedisService)
          .useValue({
            getClient: () => ({
              duplicate: (options) => {
                const client = new Redis(redisUrl!, options);
                clients.push(client);
                return client;
              },
            }),
          })
          .compile();
        const app = module.createNestApplication({ logger: false });
        app.useGlobalFilters(new HttpExceptionFilter(config));
        apps.push(app);
        await app.init();
      }
      await Promise.all(
        clients.map((client) =>
          client.status === 'ready' ? Promise.resolve() : once(client, 'ready'),
        ),
      );
    }, 15000);

    afterAll(async () => {
      await Promise.all(apps.map((app) => app.close()));
    });

    it('shares the normalized email quota across instances and IPs while allowing another account', async () => {
      const results = await Promise.all(
        Array.from({ length: 6 }, (_, i) =>
          request(apps[i % 2].getHttpServer())
            .post('/api/v1/auth/login')
            .set('CF-Connecting-IP', peers[i % 2])
            .send({
              email: i % 2 ? email.toUpperCase() : ` ${email} `,
              password: 'fixture-password',
            }),
        ),
      );
      expect(
        results.filter((response) => response.status === 200),
      ).toHaveLength(5);
      const denied = results.filter((response) => response.status === 429);
      expect(denied).toHaveLength(1);
      expect(Number(denied[0].headers['retry-after'])).toBeGreaterThan(0);
      expect(denied[0].body.retryAfterSeconds).toBeLessThanOrEqual(60);
      expect(login).toHaveBeenCalledTimes(5);
      await request(apps[0].getHttpServer())
        .post('/api/v1/auth/login')
        .set('CF-Connecting-IP', peers[0])
        .send({
          email: `another-${randomUUID()}@example.test`,
          password: 'fixture-password',
        })
        .expect(200);
    });
  },
);
