import { ConfigService } from '@nestjs/config';
import { cert, initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { PushService } from './push.service';

jest.mock('firebase-admin/app');
jest.mock('firebase-admin/messaging');

describe('PushService preferences', () => {
  it('does not send a queued parent notice whose source chore was deleted', async () => {
    const send = jest.fn();
    jest.mocked(getMessaging).mockReturnValue({ sendEachForMulticast: send });
    const prisma: any = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          deviceTokens: ['fixture'],
          pushNotificationsEnabled: true,
        }),
      },
      assignedChore: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const service = new PushService(new ConfigService(), prisma);
    expect(
      await service.sendPushNotification({
        userId: 'parent',
        title: 'Old notice',
        body: '',
        data: { choreId: 'removed', type: 'CHORE_EXPIRED' },
      }),
    ).toMatchObject({ accepted: false, reason: 'SOURCE_REMOVED' });
    expect(send).not.toHaveBeenCalled();
  });
  it('skips queued pushes while disabled and resumes after re-enabling', async () => {
    jest.mocked(cert).mockReturnValue({});
    jest.mocked(initializeApp).mockReturnValue({});
    const sendEachForMulticast = jest
      .fn()
      .mockResolvedValue({ successCount: 1, failureCount: 0 });
    jest.mocked(getMessaging).mockReturnValue({ sendEachForMulticast });
    const findUnique = jest
      .fn()
      .mockResolvedValueOnce({
        pushNotificationsEnabled: false,
        deviceTokens: ['fake-device'],
      })
      .mockResolvedValueOnce({
        pushNotificationsEnabled: true,
        deviceTokens: ['fake-device'],
      });
    const service = new PushService(
      new ConfigService({
        FIREBASE_PROJECT_ID: 'test',
        FIREBASE_CLIENT_EMAIL: 'test@example.com',
        FIREBASE_PRIVATE_KEY_B64: 'dGVzdA==',
      }),
      { user: { findUnique } } as unknown as PrismaService,
    );
    service.onModuleInit();
    const payload = {
      userId: 'parent',
      title: 'Reminder',
      body: 'Complete a task',
    };

    await service.sendPushNotification(payload);
    expect(sendEachForMulticast).not.toHaveBeenCalled();
    await service.sendPushNotification(payload);
    expect(findUnique).toHaveBeenCalledTimes(2);
    expect(sendEachForMulticast).toHaveBeenCalledWith(
      expect.objectContaining({ tokens: ['fake-device'] }),
    );
  });
});
