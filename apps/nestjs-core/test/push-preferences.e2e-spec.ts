import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';
import { JwtAuthGuard } from '../src/modules/auth/strategies/jwt-auth.guard';
import { NotificationsController } from '../src/modules/notifications/notifications.controller';
import { PrismaService } from '../src/shared/prisma/prisma.service';

describe('Push notification preferences', () => {
  let app: INestApplication;
  const user = { findUniqueOrThrow: jest.fn(), update: jest.fn() };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [NotificationsController],
      providers: [{ provide: PrismaService, useValue: { user } }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context) {
          const req = context.switchToHttp().getRequest();
          const role = req.headers['x-test-role'];
          if (!role) return false;
          req.user = { id: 'signed-in-user', role };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterAll(async () => app?.close());

  it('validates the setting and reads or changes only the signed-in parent', async () => {
    const api = request(app.getHttpServer());
    const route = '/notifications/preferences';
    const asParent = () => api.patch(route).set('x-test-role', Role.PARENT);
    user.findUniqueOrThrow.mockResolvedValueOnce({
      pushNotificationsEnabled: true,
    });
    await api
      .get(route)
      .set('x-test-role', Role.PARENT)
      .expect(200, { enabled: true });
    expect(user.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: 'signed-in-user' },
      select: { pushNotificationsEnabled: true },
    });
    await api.get(route).expect(403);
    await api
      .patch(route)
      .set('x-test-role', Role.KID)
      .send({ enabled: false })
      .expect(403);
    await asParent().send({ enabled: 'false' }).expect(400);
    expect(user.update).not.toHaveBeenCalled();

    user.update.mockResolvedValueOnce({ pushNotificationsEnabled: false });
    await asParent()
      .send({ enabled: false, userId: 'another-parent' })
      .expect(200, { enabled: false });
    expect(user.update).toHaveBeenCalledWith({
      where: { id: 'signed-in-user' },
      data: { pushNotificationsEnabled: false },
      select: { pushNotificationsEnabled: true },
    });
  });
});
