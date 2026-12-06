import 'reflect-metadata';
import {
  HttpException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { of } from 'rxjs';
import {
  rateLimitEmail,
  rateLimitIp,
  trustedProxyList,
} from './rate-limit.identity';
import { RateLimitService } from './rate-limit.service';
import { RateLimitStore } from './rate-limit.store';
import { RateLimitInterceptor } from './rate-limit.interceptor';
import { RATE_LIMIT_POLICY } from './rate-limit.decorator';
import { AuthController } from '../../modules/auth/auth.controller';
import { ChoreController } from '../../modules/chore/chore.controller';
import { UploadController } from '../../modules/upload/upload.controller';
import { LedgerController } from '../../modules/ledger/ledger.controller';
import { ShopController } from '../../modules/shop/shop.controller';
import { CallController } from '../../modules/call/call.controller';

// Unit test: giả lập request và store, không cần Redis thật.
const request = (peer: string, headers = {}) =>
  ({ socket: { remoteAddress: peer }, headers }) as Request;

// Nhóm 1: IP/header giả mạo, chuẩn hóa định danh và kiểm tra cấu hình proxy.
describe('Rate limit identity boundary', () => {
  it('ignores spoofed forwarding headers from an untrusted connection', () => {
    expect(
      rateLimitIp(
        request('203.0.113.5', {
          'cf-connecting-ip': '198.51.100.7',
          'x-forwarded-for': '198.51.100.8',
        }),
        trustedProxyList('172.16.0.0/12'),
      ),
    ).toBe('203.0.113.5');
    expect(
      rateLimitIp(
        request('127.0.0.1', { 'cf-connecting-ip': '198.51.100.7' }),
        trustedProxyList(''),
      ),
    ).toBe('127.0.0.1');
  });

  it('accepts one valid Cloudflare IP only from a configured proxy subnet', () => {
    const proxies = trustedProxyList('172.16.0.0/12,fd00::/8');
    expect(
      rateLimitIp(
        request('::ffff:172.18.0.4', { 'cf-connecting-ip': '198.51.100.7' }),
        proxies,
      ),
    ).toBe('198.51.100.7');
    expect(
      rateLimitIp(
        request('fd00::2', { 'cf-connecting-ip': '2001:db8:0:0:0:0:0:1' }),
        proxies,
      ),
    ).toBe('2001:db8::1');
    for (const header of [
      'bad',
      '198.51.100.1,198.51.100.2',
      ['198.51.100.1'],
    ]) {
      expect(
        rateLimitIp(
          request('172.18.0.4', { 'cf-connecting-ip': header }),
          proxies,
        ),
      ).toBe('172.18.0.4');
    }
  });

  it('normalizes email aliases without allowing arbitrary key sizes', () => {
    expect(rateLimitEmail('  Person@Example.COM  ')).toBe('person@example.com');
    for (const value of [
      undefined,
      {},
      ['a@example.test'],
      'x'.repeat(321),
      'bad',
    ]) {
      expect(rateLimitEmail(value)).toBeUndefined();
    }
  });

  it.each([
    'invalid',
    '127.0.0.1/33',
    '::1/129',
    '127.0.0.1/',
    '127.0.0.1/1/2',
  ])('rejects invalid proxy configuration: %s', (cidr) => {
    expect(() => trustedProxyList(cidr)).toThrow(
      'RATE_LIMIT_TRUSTED_PROXY_CIDRS',
    );
  });
});

// Nhóm 2: tạo key, ánh xạ lỗi và chặn handler trước khi thực hiện nghiệp vụ.
describe('Rate limit enforcement', () => {
  const consume = jest.fn();
  const service = new RateLimitService({
    consume,
  } as unknown as RateLimitStore);

  beforeEach(() => consume.mockReset().mockResolvedValue(0));

  it('shares email budgets across IPs and stores no raw identity', async () => {
    await service.enforce('login', {
      ip: '198.51.100.1',
      email: ' Person@Example.COM ',
    });
    const first = consume.mock.calls[0][0];
    await service.enforce('login', {
      ip: '198.51.100.2',
      email: 'person@example.com',
    });
    const second = consume.mock.calls[1][0];
    expect(first[0].key).not.toBe(second[0].key);
    expect(first.slice(1)).toEqual(second.slice(1));
    expect(JSON.stringify(first)).not.toMatch(/person|example|198\.51/);
  });

  it('returns a bounded retry delay and fails closed when Redis fails', async () => {
    consume.mockResolvedValueOnce(45);
    await expect(
      service.enforce('pinVerify', { user: 'verified-parent' }),
    ).rejects.toMatchObject({
      response: { message: 'RATE_LIMIT_EXCEEDED', retryAfterSeconds: 45 },
      status: 429,
    });
    consume.mockRejectedValueOnce(new Error('storage down'));
    await expect(
      service.enforce('pinVerify', { user: 'verified-parent' }),
    ).rejects.toMatchObject({
      response: { message: 'RATE_LIMIT_UNAVAILABLE', retryAfterSeconds: 3 },
      status: 503,
    });
  });

  it('refuses missing authenticated identities instead of sharing an unknown account', async () => {
    await expect(
      service.enforce('upload', { ip: '127.0.0.1', user: 'u' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(consume).not.toHaveBeenCalled();
  });

  // Cố tình gửi ID giả trong body để kiểm tra chỉ dùng request.user từ guard.
  it('uses verified user/family, ignoring client body identifiers', async () => {
    const limiter = { enforce: jest.fn().mockResolvedValue(undefined) };
    const interceptor = new RateLimitInterceptor(
      new Reflector(),
      limiter as unknown as RateLimitService,
      new ConfigService(),
    );
    const handler = () => {};
    Reflect.defineMetadata(RATE_LIMIT_POLICY, 'upload', handler);
    const context = {
      getType: () => 'http',
      getHandler: () => handler,
      getClass: () => class Fixture {},
      switchToHttp: () => ({
        getRequest: () => ({
          ...request('127.0.0.1'),
          user: { id: 'verified', familyId: 'family' },
          body: { userId: 'forged', familyId: 'forged' },
        }),
      }),
    } as unknown as ExecutionContext;
    const next = { handle: jest.fn(() => of('ok')) };
    await interceptor.intercept(context, next);
    expect(limiter.enforce).toHaveBeenCalledWith(
      'upload',
      expect.objectContaining({ user: 'verified', family: 'family' }),
    );
    expect(next.handle).toHaveBeenCalledTimes(1);
  });

  it('does not run the handler when the limiter rejects a request', async () => {
    const limiter = {
      enforce: jest.fn().mockRejectedValue(new HttpException('limited', 429)),
    };
    const interceptor = new RateLimitInterceptor(
      new Reflector(),
      limiter as unknown as RateLimitService,
      new ConfigService(),
    );
    const handler = () => {};
    Reflect.defineMetadata(RATE_LIMIT_POLICY, 'login', handler);
    const context = {
      getType: () => 'http',
      getHandler: () => handler,
      getClass: () => class Fixture {},
      switchToHttp: () => ({ getRequest: () => request('127.0.0.1') }),
    } as unknown as ExecutionContext;
    const next = { handle: jest.fn(() => of('ok')) };
    await expect(interceptor.intercept(context, next)).rejects.toMatchObject({
      status: 429,
    });
    expect(next.handle).not.toHaveBeenCalled();
  });

  it('leaves unmarked HTTP routes and websocket events untouched', async () => {
    const limiter = { enforce: jest.fn() };
    const interceptor = new RateLimitInterceptor(
      new Reflector(),
      limiter as unknown as RateLimitService,
      new ConfigService(),
    );
    for (const type of ['http', 'ws']) {
      const context = {
        getType: () => type,
        getHandler: () => () => {},
        getClass: () => class Fixture {},
      } as unknown as ExecutionContext;
      await interceptor.intercept(context, { handle: () => of('ok') });
    }
    expect(limiter.enforce).not.toHaveBeenCalled();
  });
});

// Nhóm 3: đọc metadata trên controller thật để phát hiện thiếu policy/Swagger.
describe('Protected route metadata', () => {
  const cases = [
    [AuthController, 'login', 'login'],
    [AuthController, 'register', 'register'],
    [AuthController, 'sendOtp', 'otpRequest'],
    [AuthController, 'verifyOtp', 'otpVerify'],
    [AuthController, 'verifyParentPin', 'pinVerify'],
    [AuthController, 'joinFamily', 'join'],
    [ChoreController, 'submitChore', 'choreSubmit'],
    [UploadController, 'getPresignedUrls', 'upload'],
    [ShopController, 'buyItem', 'rewardBuy'],
    [CallController, 'getToken', 'callToken'],
  ] as const;

  it.each(cases)(
    '%p.%s has an explicit policy and Swagger retry contract',
    (controller, method, policy) => {
      const handler =
        controller.prototype[method as keyof typeof controller.prototype];
      expect(handler).toBeDefined();
      expect(Reflect.getMetadata(RATE_LIMIT_POLICY, handler)).toBe(policy);
      const responses = Reflect.getMetadata('swagger/apiResponse', handler);
      expect(responses['429'].headers['Retry-After']).toBeDefined();
      expect(responses['503']).toBeDefined();
    },
  );

  it('keeps ledger writes in one budget and ordinary reads/logout outside it', () => {
    expect(
      Reflect.getMetadata(
        RATE_LIMIT_POLICY,
        LedgerController.prototype.createManualTransaction,
      ),
    ).toBe('ledgerWrite');
    expect(
      Reflect.getMetadata(
        RATE_LIMIT_POLICY,
        LedgerController.prototype.transferStars,
      ),
    ).toBe('ledgerWrite');
    for (const handler of [
      AuthController.prototype.getMe,
      AuthController.prototype.logout,
    ]) {
      expect(Reflect.getMetadata(RATE_LIMIT_POLICY, handler)).toBeUndefined();
    }
  });
});
