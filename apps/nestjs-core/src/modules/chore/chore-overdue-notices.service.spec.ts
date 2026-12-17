import { ChoreOverdueNoticesService } from './chore-overdue-notices.service';

describe('overdue realtime outbox', () => {
  function setup() {
    const realtime = {
      id: 'rt',
      familyId: 'family',
      userId: 'kid',
      payload: {
        type: 'CHORE_REALTIME_UPDATED',
        eventType: 'CHORE_EXPIRED',
        choreId: 'chore',
        kidId: 'kid',
      },
    };
    const push = {
      id: 'push',
      familyId: 'family',
      userId: 'kid',
      attempts: 0,
      payload: {
        type: 'CHORE_EXPIRED',
        choreId: 'chore',
        kidId: 'kid',
        realtimeEventId: 'rt',
      },
    };
    const prisma = {
      assignedChore: {
        findFirst: jest.fn().mockResolvedValue({ id: 'chore' }),
      },
      choreOverdueNotice: {
        findMany: jest
          .fn()
          .mockImplementation(({ where }) =>
            Promise.resolve(where.OR ? [realtime] : [push]),
          ),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const events = { emitToFamily: jest.fn() };
    const notifications = { queuePush: jest.fn().mockResolvedValue(undefined) };
    const service = new ChoreOverdueNoticesService(
      prisma as never,
      events as never,
      notifications as never,
    );
    return { service, prisma, events, notifications, realtime, push };
  }

  it('delivers expiry socket while push enqueue is still waiting', async () => {
    jest.useFakeTimers({ now: new Date('2030-01-01T20:00:00+07:00') });
    try {
      const f = setup();
      let release!: () => void;
      f.notifications.queuePush.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
          }),
      );
      const pendingPush = f.service.flush();
      for (let i = 0; i < 8; i++) await Promise.resolve();
      await f.service.flushRealtime();
      expect(f.events.emitToFamily).toHaveBeenCalledWith(
        'family',
        'chore_updated',
        {
          id: 'chore',
          kidId: 'kid',
          status: 'EXPIRED',
          eventId: 'rt',
        },
      );
      expect(f.prisma.choreOverdueNotice.update).toHaveBeenCalledWith({
        where: { id: 'rt' },
        data: { deliveredAt: expect.any(Date) },
      });
      expect(f.prisma.choreOverdueNotice.update).not.toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'push' } }),
      );
      release();
      await pendingPush;
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not delay realtime during quiet hours, but defers push to morning', async () => {
    jest.useFakeTimers({ now: new Date('2030-01-01T22:00:00+07:00') });
    try {
      const f = setup();
      await f.service.flush();
      await f.service.flushRealtime();
      expect(f.events.emitToFamily).toHaveBeenCalledTimes(1);
      expect(f.notifications.queuePush).not.toHaveBeenCalled();
      expect(f.prisma.choreOverdueNotice.update).toHaveBeenCalledWith({
        where: { id: 'push' },
        data: { notBefore: new Date('2030-01-02T08:00:00+07:00') },
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('socket failure stays pending and retries without queueing a push', async () => {
    const f = setup();
    f.events.emitToFamily.mockImplementationOnce(() => {
      throw new Error('socket unavailable');
    });
    await f.service.flushRealtime();
    expect(f.prisma.choreOverdueNotice.update).not.toHaveBeenCalled();
    await f.service.flushRealtime();
    expect(f.events.emitToFamily).toHaveBeenCalledTimes(2);
    expect(f.notifications.queuePush).not.toHaveBeenCalled();
  });

  it('push failure leaves realtime delivery independent', async () => {
    jest.useFakeTimers({ now: new Date('2030-01-01T20:00:00+07:00') });
    try {
      const f = setup();
      f.notifications.queuePush.mockRejectedValue(
        new Error('redis unavailable'),
      );
      await f.service.flushRealtime();
      await f.service.flush();
      expect(f.notifications.queuePush).toHaveBeenCalledTimes(1);
      expect(f.events.emitToFamily).toHaveBeenCalledTimes(1);
      expect(f.prisma.choreOverdueNotice.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'rt' },
          data: { deliveredAt: expect.any(Date) },
        }),
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('supports old outbox entries without a separate realtime row', async () => {
    jest.useFakeTimers({ now: new Date('2030-01-01T20:00:00+07:00') });
    try {
      const f = setup();
      delete (f.push.payload as any).realtimeEventId;
      f.notifications.queuePush.mockRejectedValue(
        new Error('redis unavailable'),
      );
      await f.service.flush();
      expect(f.events.emitToFamily).toHaveBeenCalledWith(
        'family',
        'chore_updated',
        expect.objectContaining({ status: 'EXPIRED', kidId: 'kid' }),
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('reminder progress uses the realtime-only lane without sending another push', async () => {
    const f = setup();
    f.realtime.payload.type = 'CHORE_REMINDER_RECORDED';
    delete (f.realtime.payload as any).eventType;
    await f.service.flushRealtime();
    expect(f.events.emitToFamily).toHaveBeenCalledWith(
      'family',
      'chore_updated',
      expect.objectContaining({ status: undefined }),
    );
    expect(f.notifications.queuePush).not.toHaveBeenCalled();
  });
});
