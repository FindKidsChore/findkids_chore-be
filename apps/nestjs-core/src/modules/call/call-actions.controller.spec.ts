import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { CallController } from './call.controller';
import { CallService } from './call.service';
import { ChatService } from '../chat/chat.service';
import { EventsGateway } from '../events/events.gateway';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { RedisService } from '../../shared/redis/redis.service';

describe('Call rejection HTTP contract (isolated auth/transport fixtures)', () => {
  let app: INestApplication;
  const rejectCallForUser = jest.fn();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [CallController],
      providers: [
        ...[
          CallService,
          ChatService,
          ConfigService,
          PrismaService,
          RedisService,
        ].map((provide) => ({ provide, useValue: {} })),
        { provide: EventsGateway, useValue: { rejectCallForUser } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context) {
          const req = context.switchToHttp().getRequest();
          if (req.headers.authorization !== 'Bearer fixture-session')
            throw new UnauthorizedException();
          req.user = { sub: 'recipient', familyId: 'family-1' };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(() => app.close());
  beforeEach(() => {
    rejectCallForUser.mockReset().mockResolvedValue({ rejected: true });
  });

  it('uses the authenticated recipient and ignores client-provided identity', async () => {
    await request(app.getHttpServer())
      .post('/chat/call/call-test-123/reject')
      .set('Authorization', 'Bearer fixture-session')
      .send({ userId: 'other', familyId: 'other' })
      .expect(200, { rejected: true });
    expect(rejectCallForUser).toHaveBeenCalledWith('call-test-123', {
      sub: 'recipient',
      familyId: 'family-1',
    });
  });
  it('requires authentication', async () => {
    await request(app.getHttpServer())
      .post('/chat/call/call-test-123/reject')
      .expect(401);
    expect(rejectCallForUser).not.toHaveBeenCalled();
  });
  it('validates the call identifier before invoking domain logic', async () => {
    await request(app.getHttpServer())
      .post('/chat/call/x/reject')
      .set('Authorization', 'Bearer fixture-session')
      .expect(400);
    expect(rejectCallForUser).not.toHaveBeenCalled();
  });
  it('acknowledges a stale/repeated call as inactive', async () => {
    rejectCallForUser.mockResolvedValue({ rejected: false });
    await request(app.getHttpServer())
      .post('/chat/call/call-test-123/reject')
      .set('Authorization', 'Bearer fixture-session')
      .expect(200, { rejected: false });
  });
});
