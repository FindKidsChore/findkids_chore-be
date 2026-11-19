import { BadRequestException } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';

describe('NotificationsController.registerDeviceToken', () => {
  it('moves a shared device token to the signed-in kid', async () => {
    const parent = { id: 'parent', deviceTokens: ['same-device', 'parent-phone'] };
    const kid = { id: 'kid', deviceTokens: ['kid-tablet'] };
    const users = [parent, kid];
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      user: {
        findMany: jest.fn(async () => users.filter((user) => user.id !== 'kid' && user.deviceTokens.includes('same-device'))),
        findUniqueOrThrow: jest.fn(async () => kid),
        update: jest.fn(async ({ where, data }) => {
          const user = users.find((item) => item.id === where.id)!;
          user.deviceTokens = data.deviceTokens;
        }),
      },
    };
    const prisma = { $transaction: jest.fn((fn) => fn(tx)) };
    const controller = new NotificationsController(prisma as any);

    await expect(controller.registerDeviceToken({ user: { sub: 'kid' } }, { token: 'same-device' }))
      .resolves.toEqual({ registered: true });
    expect(parent.deviceTokens).toEqual(['parent-phone']);
    expect(kid.deviceTokens).toEqual(['kid-tablet', 'same-device']);
    expect(tx.$queryRaw).toHaveBeenCalled();
  });

  it('does not duplicate a repeated registration', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      user: {
        findMany: jest.fn().mockResolvedValue([]),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ deviceTokens: ['same-device'] }),
        update: jest.fn(),
      },
    };
    const controller = new NotificationsController({ $transaction: (fn) => fn(tx) } as any);
    await controller.registerDeviceToken({ user: { sub: 'kid' } }, { token: 'same-device' });
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'kid' }, data: { deviceTokens: ['same-device'] },
    });
  });

  it('rejects an empty token', async () => {
    const controller = new NotificationsController({} as any);
    await expect(controller.registerDeviceToken({ user: { sub: 'kid' } }, { token: ' ' }))
      .rejects.toBeInstanceOf(BadRequestException);
  });
});
